import { and, eq, exists, isNotNull, sql, type SQLWrapper } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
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
import { changedSince, markDeleted, upsertChange } from "../synced";
import { categories, memos } from "../schema";
import { withNextSeq } from "../seq";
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
  changeToken: z.uuid(),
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

// 消えたカテゴリに入れるなら、ゴミ箱に入れた時刻(もう入っていればその時刻)。入れないなら trashedAt のまま
function trashedIfCategoryDeleted(
  db: DrizzleD1Database,
  categoryId: string,
  trashedAt: number | null | SQLWrapper,
  now: number,
) {
  const deleted = db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), isNotNull(categories.deletedAt)));
  return sql`CASE WHEN ${exists(deleted)} THEN COALESCE(${trashedAt}, ${now}) ELSE ${trashedAt} END`;
}

// 1度に返すメモの数。無料枠で1回のリクエストに使える CPU の時間(10ミリ秒)に収め、つながりが切れても、受け取り終えたページの続きから受け取れるように分ける。
// 500文字のメモ500件で、手元の Worker の CPU の時間は約5ミリ秒(分けないと、1万件で約157ミリ秒)、遅い 4G(1.6Mbit/s)で約1.5秒かかる
export const MEMOS_PER_PAGE = 500;

const app = new Hono<AppEnv>();

// since より後に変わったメモを、変わった順に MEMOS_PER_PAGE 件まで返す(削除したメモも含む)。since を省くと初めから。
// 返す seq は、続き・次に取得するときの since に使う
app.get("/", validate("query", sinceQuery), async (c) => {
  const { since } = c.req.valid("query");

  const { rows, seq } = await changedSince(c.var.db, memos, since, MEMOS_PER_PAGE);
  return c.json({
    memos: rows,
    seq,
    more: rows.length === MEMOS_PER_PAGE,
  } satisfies MemosResponse);
});

// メモを追加・編集する。なければ全部の項目で作り、あれば変えた項目(changed)だけを書き換える
// (本文を触らない操作で、古い本文を送った端末が、ほかの端末で直した本文を消さないように。
// 同じ項目を2つの端末で変えたときは、後から届いた方が勝つ)。書いた時刻は、変えたとあっても最初の値のまま。
// ゴミ箱に入れる・戻すも、ここで送る。
// 同じ変更(changeToken)を何度送っても1度しか書かないため、送信の再試行で重複せず、ほかの端末の変更も戻さない。
// 削除済みのメモは生き返らせず、削除をもう一度届ける(削除を優先する。どちらも upsertChange)。
// 応答では、付いているのに置かれていない画像を返す(MemoPatchResponse。端末が送り直す)
app.patch("/:id", validate("param", idParam), validate("json", memoPatch), async (c) => {
  const { id } = c.req.valid("param");
  const { changed, changeToken, ...input } = c.req.valid("json");
  const picked = pickFields(
    input,
    changed.filter((field) => field !== "createdAt"),
  );

  const db = c.var.db;
  // 消えたカテゴリに作る・移すメモは、ゴミ箱に入れる(カテゴリの削除を受け取る前の端末が送ったとき。
  // カテゴリの削除と同じ扱いにする。そのままだと、消えたカテゴリのまま未分類として出続けるため)。
  // カテゴリを変えない書き込み(ゴミ箱から戻す等)では入れない(戻したメモを、またゴミ箱に入れないように)
  const { categoryId } = input;
  const now = Date.now();
  const row =
    categoryId === null
      ? input
      : { ...input, trashedAt: trashedIfCategoryDeleted(db, categoryId, input.trashedAt, now) };
  const changes =
    categoryId !== null && changed.includes("categoryId")
      ? {
          ...picked,
          trashedAt: trashedIfCategoryDeleted(
            db,
            categoryId,
            changed.includes("trashedAt") ? input.trashedAt : memos.trashedAt,
            now,
          ),
        }
      : picked;
  // 結果は、番号を増やす文(withNextSeq が先頭に足す)・書き込み・届け直しの順
  const [, written, redelivered] = await withNextSeq(db, [
    upsertChange(
      db,
      memos,
      { deviceId: c.var.deviceId, token: changeToken },
      { id, ...row, trashReceivedAt: now },
      changed.includes("trashedAt") ? { ...changes, trashReceivedAt: now } : changes,
    ),
  ]);
  const live = [...written, ...redelivered].some(({ deletedAt }) => deletedAt === null);

  // 画像の一覧を変えたとき(作るときも)だけ、置かれていない画像を確かめる(本文を直すたびに、R2 を読まないように)。
  // 削除済みのメモでは確かめない(もうないメモのために、端末が画像を送り直さないように)。
  // 送り直しでは確かめる(前の応答が失われ、端末は、置かれていない画像をまだ知らないため)
  const missingImages =
    changed.includes("images") && live ? await missingImagesOf(c.env.IMAGES, input.images) : [];
  return c.json({ missingImages } satisfies MemoPatchResponse);
});

// メモを削除する(markDeleted)。ゴミ箱の「完全に削除」・空にしたカードで送られる
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");
  await markDeleted(c.var.db, memos, [id], Date.now());
  return c.body(null, 204);
});

export default app;
