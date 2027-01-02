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
} from "#shared/api";
import { IMAGE_KINDS, MAX_IMAGES, type MemoImage } from "#shared/image";
import { MAX_BODY_LENGTH } from "#shared/memo";
import type { AppEnv } from "../env";
import { imageKey } from "../image-keys";
import { markDeleted, upsertChange } from "../synced";
import { categories, memos } from "../schema";
import { withNextSeq } from "../seq";
import { idParam, memoImage, timestamp, validate } from "../validate";

// 受け付ける画像の枚数の上限。付けられる枚数(MAX_IMAGES)の10倍にする。いくつかの端末がオフラインで別々に付けた画像が合わさると
// MAX_IMAGES を超え、端末はその一覧を、本文だけを直したときも送ってくる。断ると、端末はその変更を捨てる(send.ts の settle)。
// 合わさった枚数は、端末の数 × MAX_IMAGES までにしかならない。
// 置かれているかを、1枚につき2回 R2 に確かめても(missingImagesOf)、1回のリクエストで呼べる数(1000回)に収まる
// (https://developers.cloudflare.com/workers/platform/limits/#subrequests)
export const MAX_MERGED_IMAGES = 10 * MAX_IMAGES;

// 1つの変更に添えられる、変えた画像の数の上限。送る前に付け外しを繰り返すと増えるが、ふつうに使って届く数ではない
// (超えると 400 で、端末はその変更を捨てる)。この数の ID を読んで確かめるのは、Node.js で約0.4ミリ秒(1万個では約3ミリ秒。2027-01-02)
export const MAX_CHANGED_IMAGES = 1000;

const memoInput = z.object({
  body: z.string().max(MAX_BODY_LENGTH),
  createdAt: timestamp,
  updatedAt: timestamp,
  trashedAt: timestamp.nullable(),
  categoryId: z.uuid().nullable(),
  // 1つのメモの中で、同じ画像を2度は持たない
  images: z
    .array(memoImage)
    .max(MAX_MERGED_IMAGES)
    .refine(
      (images) => new Set(images.map(({ id }) => id)).size === images.length,
      "duplicate image id",
    ),
}) satisfies z.ZodType<MemoInput>;

const memoPatch = memoInput.extend({
  changed: z.array(z.enum(MEMO_FIELDS)),
  imageIds: z.array(z.uuid()).max(MAX_CHANGED_IMAGES).optional(),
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

// サーバの画像の一覧に、送られてきた一覧(excluded)から、変えた画像(imageIds)だけを反映した一覧(shared/image.ts の mergeImages と同じ決まり)。
// 読んでから書くと、間に届いたほかの端末の画像を消すため、書き込む文の中で合わせる
function mergedImages(imageIds: readonly string[]) {
  const imageId = sql`json_extract(value, '$.id')`;
  const idsOf = (images: SQLWrapper) => sql`(SELECT ${imageId} FROM json_each(${images}))`;
  const sent = sql`excluded.images`;
  const isChanged = sql`${imageId} IN (SELECT value FROM json_each(${JSON.stringify(imageIds)}))`;
  return sql`(SELECT json_group_array(json(value) ORDER BY added, position) FROM (
    SELECT value, 0 AS added, key AS position FROM json_each(${memos.images})
    WHERE NOT ${isChanged} OR ${imageId} IN ${idsOf(sent)}
    UNION ALL
    SELECT value, 1 AS added, key AS position FROM json_each(${sent})
    WHERE ${isChanged} AND ${imageId} NOT IN ${idsOf(memos.images)}
  ))`;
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

const app = new Hono<AppEnv>();

// メモを追加・編集する。なければ全部の項目で作り、あれば変えた項目(changed)だけを書き換える
// (本文を触らない操作で、古い本文を送った端末が、ほかの端末で直した本文を消さないように。
// 同じ項目を2つの端末で変えたときは、後から届いた方が勝つ。画像だけは、付けた・外した画像(imageIds)ごとに変え、
// ほかの端末が付けた画像を残す。imageIds がなければ、一覧を丸ごと書き換える。api.ts の MemoChanges)。書いた時刻は、変えたとあっても最初の値のまま。
// ゴミ箱に入れる・戻すも、ここで送る。
// 同じ変更(changeToken)を何度送っても1度しか書かないため、送信の再試行で重複せず、ほかの端末の変更も戻さない
// (端末が待つのをやめた通信が、後の変更より遅れて届いたときは別。schema.ts の changeTokens)。
// 削除済みのメモは生き返らせず、削除をもう一度届ける(削除を優先する。どちらも upsertChange)。
// 応答では、付いているのに置かれていない画像を返す(MemoPatchResponse。端末が送り直す)
app.patch("/:id", validate("param", idParam), validate("json", memoPatch), async (c) => {
  const { id } = c.req.valid("param");
  const { changed, imageIds, changeToken, ...input } = c.req.valid("json");
  const picked = {
    ...pickFields(
      input,
      changed.filter((field) => field !== "createdAt"),
    ),
    ...(changed.includes("images") && imageIds && { images: mergedImages(imageIds) }),
  };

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
  // 送り直しでは確かめる(前の応答が失われ、端末は、置かれていない画像をまだ知らないため)。
  // 送られてきた一覧でなく、書いた後の一覧で確かめる(ほかの端末が外した画像を、端末が送り直さないように)
  const saved =
    changed.includes("images") && live
      ? await db.select({ images: memos.images }).from(memos).where(eq(memos.id, id)).get()
      : undefined;
  const missingImages = await missingImagesOf(c.env.IMAGES, saved?.images ?? []);
  return c.json({ missingImages } satisfies MemoPatchResponse);
});

// メモを削除する(markDeleted)。ゴミ箱の「完全に削除」・空にしたカードで送られる
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");
  await markDeleted(c.var.db, memos, [id], Date.now());
  return c.body(null, 204);
});

export default app;
