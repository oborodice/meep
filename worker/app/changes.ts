import { Hono } from "hono";
import { z } from "zod";
import type { ChangesResponse } from "#shared/api";
import type { AppEnv } from "../env";
import { categories, memos } from "../schema";
import { changedSince, toChanges } from "../synced";
import { since, validate } from "../validate";

// 1度に返すメモの数。無料枠で1回のリクエストに使える CPU の時間(10ミリ秒)に収め、つながりが切れても、受け取り終えたページの続きから受け取れるように分ける。
// 500文字のメモ500件で、手元の Worker の CPU の時間は約5ミリ秒(分けないと、1万件で約157ミリ秒)、遅い 4G(1.6Mbit/s)で約1.5秒かかる
export const MEMOS_PER_PAGE = 500;

const changesQuery = z.object({ categoriesSince: since, memosSince: since });

const app = new Hono<AppEnv>();

// それぞれの since より後に変わったカテゴリとメモを、変わった順に返す(削除したものも含む)。since を省くと初めから。
// 端末は数秒おきに呼ぶため、1回のリクエストで両方を返す。
// メモは MEMOS_PER_PAGE 件まで。カテゴリは数が少ないため、数の上限を付けず、変わったものを全部返す。
// 1度(1つの batch)に読むため、読む間に作られたカテゴリに入ったメモだけが、カテゴリなしで返ることはない
app.get("/", validate("query", changesQuery), async (c) => {
  const { categoriesSince, memosSince } = c.req.valid("query");

  const { db } = c.var;
  const [categoryRows, memoRows] = await db.batch([
    changedSince(db, categories, categoriesSince),
    changedSince(db, memos, memosSince, MEMOS_PER_PAGE),
  ]);
  const changedCategories = toChanges(categoryRows, categoriesSince);
  const changedMemos = toChanges(memoRows, memosSince);
  return c.json({
    categories: changedCategories.rows,
    categoriesSeq: changedCategories.seq,
    memos: changedMemos.rows,
    memosSeq: changedMemos.seq,
    more: memoRows.length === MEMOS_PER_PAGE,
  } satisfies ChangesResponse);
});

export default app;
