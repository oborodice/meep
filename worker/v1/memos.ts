import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { MemoImage } from "#shared/image";
import { categoryOf, inCategory } from "#shared/memo";
import type { AppEnv } from "../env";
import { categories, memos } from "../schema";
import { currentSeq, withNextSeq } from "../seq";
import { idParam, validate } from "../validate";

// 外部用の API で返すメモの形(外に約束した形。項目を足すのはよいが、今ある項目は変えない)。
// 時刻は UNIX 時間のミリ秒。category は今入っているカテゴリ(未分類・消えたカテゴリなら null)
export type ExternalMemo = {
  id: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  category: { id: string; name: string } | null;
  images: MemoImage[];
};

export type ExternalMemosResponse = { memos: ExternalMemo[] };

// category を省くと全部、none なら未分類だけ、カテゴリの ID ならそのカテゴリだけ
const UNCATEGORIZED = "none";
const memosQuery = z.object({
  category: z.union([z.literal(UNCATEGORIZED), z.uuid()]).optional(),
});

const app = new Hono<AppEnv>();

// ゴミ箱以外の、今あるメモを、書いた順(古い順)に返す
app.get("/", validate("query", memosQuery), async (c) => {
  const { category } = c.req.valid("query");
  const db = c.var.db;

  const [rows, existing] = await Promise.all([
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

  return c.json({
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
  } satisfies ExternalMemosResponse);
});

// メモをゴミ箱に入れる(完全には消さない。間違えても画面から戻せ、30日たてば定期処理で消える)。
// ゴミ箱に入れた時刻はサーバーの時計で付け、番号を振って、ほかの端末に差分として伝える。
// もうゴミ箱にあるなら、書き込みの条件で何も変えない(送り直しても結果は変わらない。番号の数え上げだけは進む)。
// ない・削除したメモなら 404
app.delete("/:id", validate("param", idParam), async (c) => {
  const { id } = c.req.valid("param");
  const db = c.var.db;

  const live = and(eq(memos.id, id), isNull(memos.deletedAt));
  const [memo] = await db.select({ id: memos.id }).from(memos).where(live);
  if (!memo) return c.notFound();

  await withNextSeq(db, [
    db
      .update(memos)
      .set({ trashedAt: Date.now(), seq: currentSeq })
      .where(and(live, isNull(memos.trashedAt))),
  ]);
  return c.body(null, 204);
});

export default app;
