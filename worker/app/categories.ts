import { and, eq, exists, isNotNull, isNull, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import type { CategoriesResponse, CategoryInput } from "#shared/api";
import { isValidCategoryName } from "#shared/category";
import type { AppEnv } from "../env";
import { categories, counters, memos } from "../schema";
import { currentSeq, SEQ_COUNTER, withNextSeq } from "../seq";
import { changedSince, deletion, upsertChange } from "../synced";
import { idParam, sinceQuery, timestamp, validate } from "../validate";

const categoryInput = z.object({
  // 画面と同じ決まりで確かめる(空白だけ・長すぎる名前は認めない)
  name: z.string().refine(isValidCategoryName),
  position: z.int().min(0),
  createdAt: timestamp,
  updatedAt: timestamp,
  changeToken: z.uuid(),
}) satisfies z.ZodType<CategoryInput>;

const app = new Hono<AppEnv>();

// since より後に変わったカテゴリを返す(削除したカテゴリも含む)。メモの受け取りと同じ形
app.get("/", validate("query", sinceQuery), async (c) => {
  const { since } = c.req.valid("query");

  const { rows, seq } = await changedSince(c.var.db, categories, since);
  return c.json({ categories: rows, seq } satisfies CategoriesResponse);
});

// カテゴリを追加・変更する(名前・並び順)。なければ作り、あれば上書きする(作った時刻は最初の値のまま)。
// 削除済みのカテゴリは生き返らせず、削除をもう一度届ける。もう書いた変更の送り直しでは書かない(どちらも upsertChange)
app.put("/:id", validate("param", idParam), validate("json", categoryInput), async (c) => {
  const { id } = c.req.valid("param");
  // 項目の名前を並べない(カテゴリに足した項目が、受け付けても書かれないまま、気付かれないことがないように)
  const { changeToken, createdAt, ...changes } = c.req.valid("json");

  const db = c.var.db;
  await withNextSeq(db, [
    upsertChange(
      db,
      categories,
      { deviceId: c.var.deviceId, token: changeToken },
      { id, createdAt, ...changes },
      changes,
    ),
  ]);

  return c.body(null, 204);
});

// カテゴリを削除する(削除の印を付けて残す)。中の(ゴミ箱でない)メモも、同じ書き込みでゴミ箱に入れる。
// 画面もゴミ箱に入れてから送るが、ほかの端末で足してまだ届いていないメモは、画面からは入れられず、
// 消えたカテゴリのまま未分類として出続けるため。すでに削除済みのカテゴリには何もしない。
// サーバにないカテゴリには、削除の印だけを残す(どちらも deletion)
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");

  const db = c.var.db;
  const now = Date.now();
  await withNextSeq(db, [[deletion(db, categories, id, now), ...trashMemosIn(db, id, now)]]);

  return c.body(null, 204);
});

// 今の番号で消したばかりのカテゴリの、ゴミ箱でないメモをゴミ箱に入れる。番号は今の番号の続きを1件ずつ振り、
// 振った分だけ数える番号を進める(番号は重ねられないため。どのメモに番号をいくつ振るかは、書き込む前には分からない)
function trashMemosIn(db: DrizzleD1Database, categoryId: string, now: number) {
  const justDeleted = db
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        eq(categories.id, categoryId),
        isNotNull(categories.deletedAt),
        eq(categories.seq, currentSeq),
      ),
    );
  // 番号を振る順を、書き込みの途中で変わらないように先に決める
  const live = db
    .select({
      id: memos.id,
      rank: sql<number>`ROW_NUMBER() OVER (ORDER BY ${memos.id})`.as("rank"),
    })
    .from(memos)
    .where(
      and(
        eq(memos.categoryId, categoryId),
        isNull(memos.trashedAt),
        isNull(memos.deletedAt),
        exists(justDeleted),
      ),
    )
    .as("live");
  return [
    db
      .update(memos)
      .set({ trashedAt: now, seq: sql`${currentSeq} + ${live.rank}` })
      .from(live)
      .where(eq(memos.id, live.id)),
    db
      .update(counters)
      .set({ value: sql`(SELECT MAX(${memos.seq}) FROM ${memos})` })
      .where(
        and(
          eq(counters.name, SEQ_COUNTER),
          sql`${counters.value} < (SELECT MAX(${memos.seq}) FROM ${memos})`,
        ),
      ),
  ] as const;
}

export default app;
