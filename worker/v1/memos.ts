import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, asc, eq, isNull } from "drizzle-orm";
import { categoryOf, inCategory, TRASH_DAYS } from "#shared/memo";
import type { AppEnv } from "../env";
import { categories, memos } from "../schema";
import { currentSeq, withNextSeq } from "../seq";
import { idParam, invalidRequestHook, memoImage } from "../validate";

// 外部用のメモの API。受け取る値と返す形を createRoute に書き、そこから OpenAPI の仕様を作る。
// 返す JSON がこの形と合っているかは、型チェックで確かめられる

// 外部用の API で返すメモの形(外の道具が頼る形。項目を足すのはよいが、今ある項目は、理由なく変えない)。
// 説明の文は、仕様(openapi.yml)に出る。外部の人が読むため、英語で書く
const UNIX_MS_DESCRIPTION = "UNIX time in milliseconds";
const externalMemo = z
  .object({
    id: z.uuid().describe("Memo ID"),
    body: z.string().describe("Memo text (may be empty when the memo has images)"),
    createdAt: z.int().describe(`When the memo was written (${UNIX_MS_DESCRIPTION})`),
    updatedAt: z.int().describe(`When the memo was last edited (${UNIX_MS_DESCRIPTION})`),
    category: z
      .object({ id: z.uuid(), name: z.string() })
      .nullable()
      .describe("The category the memo is in, or null when uncategorized"),
    images: z
      .array(memoImage)
      .describe(
        "Images attached to the memo, in the order they were attached. Only metadata, with the width and height in pixels; the image data cannot be fetched with this API yet",
      ),
  })
  .openapi("Memo");
const externalMemosResponse = z.object({ memos: z.array(externalMemo) });

export type ExternalMemo = z.infer<typeof externalMemo>;
export type ExternalMemosResponse = z.infer<typeof externalMemosResponse>;

// エラーの応答(どの API も同じ形)
const errorResponse = z.object({ error: z.string() }).openapi("Error");
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: errorResponse } },
});
// 専用トークンの確かめ(index.ts)で返る 401。どの API にも載せる
const unauthorizedResponse = error("The API token is missing or wrong");
// 400。操作ごとの理由のほか、どの操作も、知らないパラメータを断る。
// 専用トークンの確かめ(index.ts)も、Authorization の形がおかしければ 400 を返すため、それも書き足す
const badRequest = (reason: string) =>
  error(
    `${reason}, the query has a parameter that this operation does not know, or the Authorization header is malformed`,
  );
// D1 の障害等、予期しないエラーで返る 500(worker/index.ts の onError)。どの API にも載せる
const serverErrorResponse = error("The server failed");

// クエリは、どの操作も z.strictObject で受け、知らない名前を断る。黙って捨てると、絞り込みの名前を打ち間違えた道具に、
// 全部のメモを返してしまうため。パラメータのない操作も、空の形(noQuery)で受ける(試すつもりの ?dryRun=true 等で、本当に動かさないように)
const noQuery = z.strictObject({});

// category を省くと全部、none なら未分類だけ、カテゴリの ID ならそのカテゴリだけ
const UNCATEGORIZED = "none";
const memosQuery = z.strictObject({
  category: z
    .union([z.literal(UNCATEGORIZED), z.uuid()])
    .optional()
    .describe(
      "A category ID to get only the memos in that category, or `none` to get only the uncategorized ones. Omit to get all",
    ),
});

const listMemos = createRoute({
  method: "get",
  path: "/",
  operationId: "listMemos",
  summary: "List memos",
  description:
    "Returns the memos that are not in the trash, oldest first (ties by ID). Memos whose category was deleted count as uncategorized.",
  request: { query: memosQuery },
  responses: {
    200: {
      description: "The memos",
      content: { "application/json": { schema: externalMemosResponse } },
    },
    400: badRequest("`category` is neither a category ID nor `none`"),
    401: unauthorizedResponse,
    500: serverErrorResponse,
  },
});

const trashMemo = createRoute({
  method: "delete",
  path: "/{id}",
  operationId: "trashMemo",
  summary: "Move a memo to the trash",
  description: `Moves the memo to the trash instead of deleting it for good: it can be restored from the app, and is deleted after ${TRASH_DAYS} days. A memo already in the trash is left as it is, so retrying is safe.`,
  request: { params: idParam, query: noQuery },
  responses: {
    204: { description: "Moved to the trash (or already there)" },
    400: badRequest("The ID is not a UUID"),
    401: unauthorizedResponse,
    404: error("No such memo, or it has been deleted"),
    500: serverErrorResponse,
  },
});

// 正しくない値は、画面用の API と同じ形の 400 で返す
const app = new OpenAPIHono<AppEnv>({ defaultHook: invalidRequestHook });

// ゴミ箱以外の、今あるメモを、書いた順(古い順)に、カテゴリの名前を付けて返す
app.openapi(listMemos, async (c) => {
  const { category } = c.req.valid("query");
  const db = c.var.db;

  const [rows, existing] = await Promise.all([
    // 条件と並びは、索引 memos_live_created と合わせる(schema.ts)
    db
      .select()
      .from(memos)
      .where(and(isNull(memos.deletedAt), isNull(memos.trashedAt)))
      .orderBy(asc(memos.createdAt), asc(memos.id)),
    db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(isNull(categories.deletedAt)),
  ]);

  // 今あるカテゴリを、ID から返す形({ id, name })で引ける表
  const byId = new Map(existing.map((category) => [category.id, category]));
  const ids = new Set(byId.keys());
  const picked =
    category === undefined
      ? rows
      : inCategory(rows, category === UNCATEGORIZED ? null : category, ids);

  return c.json(
    {
      memos: picked.map((memo) => {
        const categoryId = categoryOf(memo, ids);
        return {
          id: memo.id,
          body: memo.body,
          createdAt: memo.createdAt,
          updatedAt: memo.updatedAt,
          category: categoryId === null ? null : (byId.get(categoryId) ?? null),
          images: memo.images,
        };
      }),
    },
    200,
  );
});

// メモをゴミ箱に入れる(完全には消さない。間違えても画面から戻せ、TRASH_DAYS 日たてば定期処理で消える)。
// ゴミ箱に入れた時刻はサーバの時計で付け、番号を振って、ほかの端末に差分として伝える。
// もうゴミ箱にあるなら、書き込みの条件で何も変えない(送り直しても結果は変わらない。番号の数え上げだけは進む)。
// ない・削除したメモなら 404
app.openapi(trashMemo, async (c) => {
  const { id } = c.req.valid("param");
  const db = c.var.db;

  const live = and(eq(memos.id, id), isNull(memos.deletedAt));
  const [memo] = await db.select({ id: memos.id }).from(memos).where(live);
  if (!memo) return c.notFound();

  await withNextSeq(db, [
    [
      db
        .update(memos)
        .set({ trashedAt: Date.now(), seq: currentSeq })
        .where(and(live, isNull(memos.trashedAt))),
    ],
  ]);
  return c.body(null, 204);
});

export default app;
