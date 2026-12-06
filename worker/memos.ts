import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import type { MemoInput, MemosResponse } from "#shared/api";
import { MAX_BODY_LENGTH } from "#shared/memo";
import { requireDevice } from "./auth";
import type { AppEnv } from "./env";
import { counters, memos } from "./schema";
import { validate } from "./validate";

const timestamp = z.int().min(0); // ミリ秒
const idParam = z.object({ id: z.uuid() });
const sinceQuery = z.object({ since: z.coerce.number().int().min(0).default(0) });
const memoInput = z.object({
  body: z.string().max(MAX_BODY_LENGTH),
  createdAt: timestamp,
  updatedAt: timestamp,
  trashedAt: timestamp.nullable(),
}) satisfies z.ZodType<MemoInput>;

// 変更のたびに、番号を1つ増やしてから書き込む(1つのトランザクション)。
// statement の中では、増やした番号を currentSeq で読む
const SEQ_COUNTER = "memos_seq";
const currentSeq = sql`(SELECT ${counters.value} FROM ${counters} WHERE ${counters.name} = ${SEQ_COUNTER})`;

function withNextSeq(db: DrizzleD1Database, statement: BatchItem<"sqlite">) {
  return db.batch([
    db
      .update(counters)
      .set({ value: sql`${counters.value} + 1` })
      .where(eq(counters.name, SEQ_COUNTER)),
    statement,
  ]);
}

const app = new Hono<AppEnv>();

// メモは、ログインした端末からだけ読み書きできる
app.use(requireDevice);

// since より後に変わったメモを返す(削除したメモも含む)。since を省くと全件。
// 返す seq は、次に取得するときの since に使う
app.get("/", validate("query", sinceQuery), async (c) => {
  const { since } = c.req.valid("query");

  const results = await c.var.db
    .select()
    .from(memos)
    .where(gt(memos.seq, since))
    .orderBy(memos.seq);

  return c.json({
    memos: results.map(({ seq: _seq, ...memo }) => memo),
    seq: results.at(-1)?.seq ?? since,
  } satisfies MemosResponse);
});

// メモを追加・編集する。なければ作り、あれば本文・編集した時刻・ゴミ箱に入れた時刻を上書きする(書いた時刻は最初の値のまま)。
// ゴミ箱に入れる・戻すも、ここで送る。
// 同じ内容を何度送っても結果は変わらないため、送信の再試行で重複しない。
// 削除済みのメモは生き返らせない(削除を優先する)
app.put("/:id", validate("param", idParam), validate("json", memoInput), async (c) => {
  const { id } = c.req.valid("param");
  const { body, createdAt, updatedAt, trashedAt } = c.req.valid("json");

  const db = c.var.db;
  await withNextSeq(
    db,
    db
      .insert(memos)
      .values({ id, body, createdAt, updatedAt, trashedAt, deletedAt: null, seq: currentSeq })
      .onConflictDoUpdate({
        target: memos.id,
        set: { body, updatedAt, trashedAt, seq: currentSeq },
        setWhere: isNull(memos.deletedAt),
      }),
  );

  return c.body(null, 204);
});

// メモを削除する。削除の印(deleted_at)を付けて残し、削除もほかの端末に差分として伝える(論理削除)。
// すでに削除済みのメモ・サーバーにないメモには何もしない(同じ削除を何度送っても結果は変わらない)
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");

  const db = c.var.db;
  await withNextSeq(
    db,
    db
      .update(memos)
      .set({ deletedAt: Date.now(), seq: currentSeq })
      .where(and(eq(memos.id, id), isNull(memos.deletedAt))),
  );

  return c.body(null, 204);
});

export default app;
