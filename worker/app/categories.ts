import { isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { CategoriesResponse, CategoryInput } from "#shared/api";
import { isValidCategoryName } from "#shared/category";
import type { AppEnv } from "../env";
import { categories } from "../schema";
import { currentSeq, withNextSeq } from "../seq";
import { changedSince, markDeleted, resendDeletion } from "../synced";
import { idParam, sinceQuery, timestamp, validate } from "../validate";

const categoryInput = z.object({
  // 画面と同じ決まりで確かめる(空白だけ・長すぎる名前は認めない)
  name: z.string().refine(isValidCategoryName),
  position: z.int().min(0),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodType<CategoryInput>;

const app = new Hono<AppEnv>();

// since より後に変わったカテゴリを返す(削除したカテゴリも含む)。メモの受け取りと同じ形
app.get("/", validate("query", sinceQuery), async (c) => {
  const { since } = c.req.valid("query");

  const { rows, seq } = await changedSince(c.var.db, categories, since);
  return c.json({ categories: rows, seq } satisfies CategoriesResponse);
});

// カテゴリを追加・変更する(名前・並び順)。なければ作り、あれば上書きする(作った時刻は最初の値のまま)。
// 削除済みのカテゴリは生き返らせず、削除をもう一度届ける(削除を優先する。resendDeletion)
app.put("/:id", validate("param", idParam), validate("json", categoryInput), async (c) => {
  const { id } = c.req.valid("param");
  const { name, position, createdAt, updatedAt } = c.req.valid("json");

  const db = c.var.db;
  await withNextSeq(db, [
    [
      db
        .insert(categories)
        .values({ id, name, position, createdAt, updatedAt, deletedAt: null, seq: currentSeq })
        .onConflictDoUpdate({
          target: categories.id,
          set: { name, position, updatedAt, seq: currentSeq },
          setWhere: isNull(categories.deletedAt),
        }),
      resendDeletion(db, categories, id),
    ],
  ]);

  return c.body(null, 204);
});

// カテゴリを削除する(削除の印を付けて残す)。中のメモは、画面がゴミ箱に入れてから送る(ここでは触れない)。
// すでに削除済み・サーバにないカテゴリには何もしない
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");

  await markDeleted(c.var.db, categories, [id], Date.now());

  return c.body(null, 204);
});

export default app;
