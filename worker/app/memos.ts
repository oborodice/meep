import { isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  MEMO_FIELDS,
  pickFields,
  type MemoInput,
  type MemoPatch,
  type MemoPatchResponse,
  type MemosResponse,
} from "#shared/api";
import { IMAGE_KINDS, MAX_IMAGES, type MemoImage } from "#shared/image";
import { MAX_BODY_LENGTH } from "#shared/memo";
import type { AppEnv } from "../env";
import { imageKey } from "../image-keys";
import { changedSince, markDeleted, resendDeletion } from "../synced";
import { memos } from "../schema";
import { currentSeq, withNextSeq } from "../seq";
import { idParam, memoImage, sinceQuery, timestamp, validate } from "../validate";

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

const memoPatch = memoInput.extend({
  changed: z.array(z.enum(MEMO_FIELDS)),
}) satisfies z.ZodType<MemoPatch>;

// 付いている画像のうち、R2 に置かれていない画像(大きい画像とサムネイルのどちらかがない)の ID
async function missingImagesOf(bucket: R2Bucket, images: readonly MemoImage[]): Promise<string[]> {
  const missing = await Promise.all(
    images.map(async ({ id }) => {
      const found = await Promise.all(IMAGE_KINDS.map((kind) => bucket.head(imageKey(id, kind))));
      return found.includes(null) ? [id] : [];
    }),
  );
  return missing.flat();
}

const app = new Hono<AppEnv>();

// since より後に変わったメモを返す(削除したメモも含む)。since を省くと全件。
// 返す seq は、次に取得するときの since に使う
app.get("/", validate("query", sinceQuery), async (c) => {
  const { since } = c.req.valid("query");

  const { rows, seq } = await changedSince(c.var.db, memos, since);
  return c.json({ memos: rows, seq } satisfies MemosResponse);
});

// メモを追加・編集する。なければ全部の項目で作り、あれば変えた項目(changed)だけを書き換える
// (本文を触らない操作で、古い本文を送った端末が、ほかの端末で直した本文を消さないように。
// 同じ項目を2つの端末で変えたときは、後から届いた方が勝つ)。書いた時刻は、変えたとあっても最初の値のまま。
// ゴミ箱に入れる・戻すも、ここで送る。
// 同じ内容を何度送っても結果は変わらないため、送信の再試行で重複しない。
// 削除済みのメモは生き返らせず、削除をもう一度届ける(削除を優先する。resendDeletion)。
// 応答では、付いているのに置かれていない画像を返す(MemoPatchResponse。端末が送り直す)
app.patch("/:id", validate("param", idParam), validate("json", memoPatch), async (c) => {
  const { id } = c.req.valid("param");
  const { changed, ...input } = c.req.valid("json");
  const changes = pickFields(
    input,
    changed.filter((field) => field !== "createdAt"),
  );

  const db = c.var.db;
  // 結果は、番号を増やす文(withNextSeq が先頭に足す)・書き込み・削除の届け直しの順
  const [, upserted] = await withNextSeq(db, [
    [
      db
        .insert(memos)
        .values({ id, ...input, deletedAt: null, seq: currentSeq })
        .onConflictDoUpdate({
          target: memos.id,
          set: { ...changes, seq: currentSeq },
          setWhere: isNull(memos.deletedAt),
        })
        .returning({ id: memos.id }),
      resendDeletion(db, memos, id),
    ],
  ]);

  // 画像の一覧を変えたとき(作るときも)だけ、置かれていない画像を確かめる(本文を直すたびに、R2 を読まないように)。
  // 削除済みのメモでは確かめない(もうないメモのために、端末が画像を送り直さないように)。
  // 削除済みかは、書き込みが返した行で分かる(削除済みなら書き換えず、行を返さない。別に読み直さずに済む)
  const missingImages =
    changed.includes("images") && upserted.length > 0
      ? await missingImagesOf(c.env.IMAGES, input.images)
      : [];
  return c.json({ missingImages } satisfies MemoPatchResponse);
});

// メモを削除する(markDeleted)。ゴミ箱の「完全に削除」・空にしたカードで送られる
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");
  await markDeleted(c.var.db, memos, [id], Date.now());
  return c.body(null, 204);
});

export default app;
