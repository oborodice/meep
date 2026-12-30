import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { beforeAll, describe, expect, it, onTestFinished } from "vitest";
import type { ChangesResponse } from "#shared/api";
import type { AppEnv } from "../env";
import { newId, signIn } from "../test/api";
import * as categoryApi from "../test/categories";
import { callChangesApi, pullChanges } from "../test/changes";
import * as memoApi from "../test/memos";
import { expectInvalid } from "../test/responses";
import changes, { MEMOS_PER_PAGE } from "./changes";

beforeAll(signIn);

// どちらも、今までに変わったものを受け取り終えた所(次の since)
async function received(): Promise<{ categoriesSince: number; memosSince: number }> {
  const { categoriesSeq, memosSeq } = await pullChanges();
  return { categoriesSince: categoriesSeq, memosSince: memosSeq };
}

const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);

describe("差分の受け取り(GET)", () => {
  it("since を省くと、カテゴリもメモも、削除したものも含めて初めから返す", async () => {
    const [category, memo] = [newId(), newId()];
    await categoryApi.put(category, "カテゴリ");
    await memoApi.save(memo, "メモ");
    await categoryApi.remove(category);
    await memoApi.remove(memo);

    const { categories, memos } = await pullChanges();
    const deleted = { deletedAt: expect.any(Number) };
    expect(categories.find(({ id }) => id === category)).toMatchObject(deleted);
    expect(memos.find(({ id }) => id === memo)).toMatchObject(deleted);
  });

  it("カテゴリもメモも、それぞれの since より後に変わったものだけを、変わった順に返す", async () => {
    await categoryApi.put(newId(), "前のカテゴリ");
    await memoApi.save(newId(), "前のメモ");
    const since = await received();
    const [a, b, c, d] = [newId(), newId(), newId(), newId()];
    await categoryApi.put(b, "B");
    await memoApi.save(d, "d");
    await categoryApi.put(a, "A");
    await memoApi.save(c, "c");

    const page = await pullChanges(since);
    expect(ids(page.categories)).toEqual([b, a]);
    expect(ids(page.memos)).toEqual([d, c]);
    // 番号はカテゴリとメモで共通のため、間に変わった相手の分だけ離れる
    expect(page.memosSeq).toBe(page.categoriesSeq + 1);

    // 片方だけを受け取り終えていれば、もう片方だけを返す
    const memosLeft = await pullChanges({ ...since, categoriesSince: page.categoriesSeq });
    expect([memosLeft.categories, ids(memosLeft.memos)]).toEqual([[], [d, c]]);
    const categoriesLeft = await pullChanges({ ...since, memosSince: page.memosSeq });
    expect([ids(categoriesLeft.categories), categoriesLeft.memos]).toEqual([[b, a], []]);
  });

  it("変わったものがなければ空で、番号はそれぞれの since のまま", async () => {
    const { categoriesSince, memosSince } = await received();
    expect(await pullChanges({ categoriesSince, memosSince })).toEqual({
      categories: [],
      categoriesSeq: categoriesSince,
      memos: [],
      memosSeq: memosSince,
      more: false,
    });
  });

  it("画面のカテゴリ・メモと同じ名前の形で返し、中の番号(seq)は出さない", async () => {
    const since = await received();
    const [category, memo] = [newId(), newId()];
    const times = { createdAt: 10, updatedAt: 20 };
    await categoryApi.put(category, "買い物", { position: 3, ...times });
    await memoApi.save(memo, "形", times);

    const page = await pullChanges(since);
    expect(page.categories).toEqual([
      { id: category, name: "買い物", position: 3, ...times, deletedAt: null },
    ]);
    expect(page.memos).toEqual([
      {
        id: memo,
        body: "形",
        ...times,
        trashedAt: null,
        categoryId: null,
        images: [],
        deletedAt: null,
      },
    ]);
  });

  it(`メモは${MEMOS_PER_PAGE}件まで返し、続きが残っているかもしれないかを伝える。カテゴリは、初めのページで、数によらず全部返す`, async () => {
    const since = await received();
    // ほかのテストは、全件が1ページに収まる前提で受け取るため、残さない
    onTestFinished(async () => {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM memos WHERE seq > ?1").bind(since.memosSince),
        env.DB.prepare("DELETE FROM categories WHERE seq > ?1").bind(since.categoriesSince),
      ]);
    });
    const rows = Array.from({ length: MEMOS_PER_PAGE + 1 }, newId);
    const start = Math.max(since.memosSince, since.categoriesSince);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO memos (id, body, created_at, updated_at, seq)
         SELECT value, '', 1, 1, ?1 + key + 1 FROM json_each(?2)`,
      ).bind(start, JSON.stringify(rows)),
      // メモより後の番号にする(後のページのメモが入っているカテゴリも、初めのページで届くように)
      env.DB.prepare(
        `INSERT INTO categories (id, name, position, created_at, updated_at, seq)
         SELECT value, 'カテゴリ', 0, 1, 1, ?1 + key + 1 FROM json_each(?2)`,
      ).bind(start + rows.length, JSON.stringify(rows)),
    ]);

    const first = await pullChanges(since);
    expect(ids(first.memos)).toEqual(rows.slice(0, MEMOS_PER_PAGE));
    expect(ids(first.categories)).toEqual(rows);
    expect(first.more).toBe(true);
    const rest = await pullChanges({
      categoriesSince: first.categoriesSeq,
      memosSince: first.memosSeq,
    });
    expect(rest).toMatchObject({ categories: [], memos: [{ id: rows.at(-1) }], more: false });
    // ちょうど上限の数が残っているときは、続きがあるかもしれないとし、次に空を返す
    const exact = await pullChanges({ memosSince: start + 1 });
    expect(exact).toMatchObject({ memos: { length: MEMOS_PER_PAGE }, more: true });
    expect(await pullChanges({ memosSince: exact.memosSeq })).toMatchObject({
      memos: [],
      memosSeq: exact.memosSeq,
      more: false,
    });
  });

  // 数字でないもの等は、validate のテストで確かめている
  it.each(["categoriesSince", "memosSince"])("%s が負の数なら 400", async (name) => {
    await expectInvalid(await callChangesApi({ [name]: -1 }));
  });

  it("受け取る間にほかの端末がカテゴリと中のメモを作っても、メモだけがカテゴリなしで返ることはない", async () => {
    const since = await received();
    const category = newId();
    const arrive = async () => {
      await categoryApi.put(category, "作ったばかり");
      await memoApi.save(newId(), "中のメモ", { categoryId: category });
    };
    // メモを読む直前に届ける。カテゴリと1度に(batch で)読むなら、そのどちらよりも前になる
    const DB = {
      prepare: (query: string) => {
        const statement = env.DB.prepare(query);
        if (!query.includes('from "memos"')) return statement;
        const bindOf = statement.bind.bind(statement);
        const bind = (...values: unknown[]) => {
          const bound = bindOf(...values);
          const raw = bound.raw.bind(bound);
          return Object.assign(bound, { raw: () => arrive().then(() => raw()) });
        };
        return Object.assign(statement, { bind });
      },
      batch: (statements: D1PreparedStatement[]) => arrive().then(() => env.DB.batch(statements)),
    } as unknown as D1Database;
    const app = new Hono<AppEnv>()
      .use(async (c, next) => {
        c.set("db", drizzle(DB));
        await next();
      })
      .route("/", changes);

    const res = await app.request(
      `/?categoriesSince=${since.categoriesSince}&memosSince=${since.memosSince}`,
    );
    const page: ChangesResponse = await res.json();
    expect(page.memos).toMatchObject([{ categoryId: category }]);
    expect(ids(page.categories)).toEqual([category]);
  });
});
