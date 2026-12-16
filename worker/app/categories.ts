import { and, eq, gt, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { CategoriesResponse, CategoryInput } from "#shared/api";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { isBlank } from "#shared/memo";
import { requireDevice } from "./auth";
import type { AppEnv } from "../env";
import { categories } from "../schema";
import { currentSeq, withNextSeq } from "../seq";
import { idParam, sinceQuery, timestamp, validate } from "../validate";

const categoryInput = z.object({
  // 空白だけの名前は認めない(画面も同じ決まりで、追加・変更させない)
  name: z
    .string()
    .max(MAX_CATEGORY_NAME_LENGTH)
    .refine((name) => !isBlank(name)),
  position: z.int().min(0),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodType<CategoryInput>;

const app = new Hono<AppEnv>();

// カテゴリも、サインインした端末からだけ読み書きできる
app.use(requireDevice);

// since より後に変わったカテゴリを返す(削除したカテゴリも含む)。メモの受け取りと同じ形
app.get("/", validate("query", sinceQuery), async (c) => {
  const { since } = c.req.valid("query");

  const results = await c.var.db
    .select()
    .from(categories)
    .where(gt(categories.seq, since))
    .orderBy(categories.seq);

  return c.json({
    categories: results.map(({ seq: _seq, ...category }) => category),
    seq: results.at(-1)?.seq ?? since,
  } satisfies CategoriesResponse);
});

// カテゴリを追加・変更する(名前・並び順)。メモと同じく、なければ作り、あれば上書きする(作った時刻は最初の値のまま)。
// 削除済みのカテゴリは生き返らせない(削除を優先する)
app.put("/:id", validate("param", idParam), validate("json", categoryInput), async (c) => {
  const { id } = c.req.valid("param");
  const { name, position, createdAt, updatedAt } = c.req.valid("json");

  const db = c.var.db;
  await withNextSeq(db, [
    db
      .insert(categories)
      .values({ id, name, position, createdAt, updatedAt, deletedAt: null, seq: currentSeq })
      .onConflictDoUpdate({
        target: categories.id,
        set: { name, position, updatedAt, seq: currentSeq },
        setWhere: isNull(categories.deletedAt),
      }),
  ]);

  return c.body(null, 204);
});

// カテゴリを削除する(削除の印を付けて残す)。中のメモは、画面がゴミ箱に入れてから送る(ここでは触れない)。
// すでに削除済み・サーバーにないカテゴリには何もしない
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");

  const db = c.var.db;
  await withNextSeq(db, [
    db
      .update(categories)
      .set({ deletedAt: Date.now(), seq: currentSeq })
      .where(and(eq(categories.id, id), isNull(categories.deletedAt))),
  ]);

  return c.body(null, 204);
});

export default app;
