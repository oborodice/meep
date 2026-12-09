import { and, eq, gt, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import type { MemoInput, MemosResponse } from "#shared/api";
import { IMAGE_TYPES, MAX_IMAGES } from "#shared/image";
import { MAX_BODY_LENGTH } from "#shared/memo";
import { requireDevice } from "./auth";
import type { AppEnv } from "../env";
import { memos } from "../schema";
import { currentSeq, withNextSeq } from "../seq";
import { idParam, sinceQuery, timestamp, validate } from "../validate";

// 画像の1枚。幅と高さは1以上の整数(ピクセル)
const memoImage = z.object({
  id: z.uuid(),
  width: z.int().min(1),
  height: z.int().min(1),
  type: z.enum(IMAGE_TYPES),
});

const memoInput = z.object({
  body: z.string().max(MAX_BODY_LENGTH),
  createdAt: timestamp,
  updatedAt: timestamp,
  trashedAt: timestamp.nullable(),
  categoryId: z.uuid().nullable(),
  // 1つのメモの中で、同じ画像を2度は持たない
  images: z
    .array(memoImage)
    .max(MAX_IMAGES)
    .refine(
      (images) => new Set(images.map(({ id }) => id)).size === images.length,
      "duplicate image id",
    ),
}) satisfies z.ZodType<MemoInput>;

// メモに削除の印(deleted_at)を付けて残し、削除もほかの端末に差分として伝える(論理削除)。
// すでに削除済みのメモ・サーバーにないメモには何もしない(同じ削除を何度送っても結果は変わらない)。
// API の削除と、ゴミ箱の期限切れ(trash.ts)で使う
export async function markDeleted(
  db: DrizzleD1Database,
  ids: readonly string[],
  now: number,
): Promise<void> {
  const [first, ...rest] = ids.map((id) =>
    db
      .update(memos)
      .set({ deletedAt: now, seq: currentSeq })
      .where(and(eq(memos.id, id), isNull(memos.deletedAt))),
  );
  if (first) await withNextSeq(db, [first, ...rest]);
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

// メモを追加・編集する。なければ作り、あれば本文・編集した時刻・ゴミ箱に入れた時刻・カテゴリ・画像を上書きする(書いた時刻は最初の値のまま)。
// ゴミ箱に入れる・戻すも、ここで送る。
// 同じ内容を何度送っても結果は変わらないため、送信の再試行で重複しない。
// 削除済みのメモは生き返らせない(削除を優先する)
app.put("/:id", validate("param", idParam), validate("json", memoInput), async (c) => {
  const { id } = c.req.valid("param");
  const { body, createdAt, updatedAt, trashedAt, categoryId, images } = c.req.valid("json");

  const db = c.var.db;
  await withNextSeq(db, [
    db
      .insert(memos)
      .values({
        id,
        body,
        createdAt,
        updatedAt,
        trashedAt,
        categoryId,
        images,
        deletedAt: null,
        seq: currentSeq,
      })
      .onConflictDoUpdate({
        target: memos.id,
        set: { body, updatedAt, trashedAt, categoryId, images, seq: currentSeq },
        setWhere: isNull(memos.deletedAt),
      }),
  ]);

  return c.body(null, 204);
});

// メモを削除する(markDeleted)。ゴミ箱の「完全に削除」・空にしたカードで送られる
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");
  await markDeleted(c.var.db, [id], Date.now());
  return c.body(null, 204);
});

export default app;
