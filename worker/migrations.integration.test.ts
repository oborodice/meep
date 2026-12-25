// マイグレーションを、行の入った D1 に当てて確かめる(ほかのテストは、空の D1 に当てるだけのため、行を消しても通ってしまう)。
// 出した版のマイグレーションが書き換えられていないかは、CI が見る(.github/workflows/ci.yml)
import { type D1Migration, applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

// どちらも、テストのときだけ vitest.config.ts から渡す
const { EMPTY_DB, TEST_MIGRATIONS } = env as Env & {
  EMPTY_DB: D1Database;
  TEST_MIGRATIONS: D1Migration[];
};

// ここまでを当てた D1 に、下の行を入れる(v0.2.0 の最後のもの)。
// 後のマイグレーションで増えたテーブルと列も確かめるには、これを進め、行に足す
const FILLED_AFTER = "0007_add_change_tokens.sql";

const memo = {
  body: "本文",
  created_at: 1,
  updated_at: 2,
  trashed_at: null,
  category_id: "category",
  images: '[{"id":"image","width":4,"height":3,"type":"image/webp"}]',
  change_tokens: '{"device":"token"}',
  deleted_at: null,
};
const category = {
  name: "カテゴリ",
  position: 1,
  created_at: 1,
  updated_at: 2,
  change_tokens: '{"device":"token"}',
  deleted_at: null,
};
const ROWS: Record<string, Record<string, string | number | null>[]> = {
  memos: [
    { ...memo, id: "live", seq: 1 },
    { ...memo, id: "trashed", trashed_at: 3, seq: 2 },
    { ...memo, id: "deleted", deleted_at: 3, seq: 3 },
  ],
  categories: [
    { ...category, id: "category", seq: 4 },
    { ...category, id: "deleted-category", deleted_at: 3, seq: 5 },
  ],
  // memos_seq の行は、マイグレーションが入れている
  counters: [{ name: "memos_seq", value: 5 }],
  devices: [
    { id: "device", token_hash: "hash", user_agent: "agent", created_at: 1, last_used_at: 2 },
  ],
  sign_in_attempts: [{ key: "*", failures: 1, last_failed_at: 2, locked_until: 3 }],
};

it("後から足したマイグレーションは、前からある行を、消しも書き換えもしない", async () => {
  const filledAfter = TEST_MIGRATIONS.findIndex(({ name }) => name === FILLED_AFTER);
  await applyD1Migrations(EMPTY_DB, TEST_MIGRATIONS.slice(0, filledAfter + 1));
  await EMPTY_DB.batch(
    Object.entries(ROWS).flatMap(([table, rows]) =>
      rows.map((row) => {
        const columns = Object.keys(row);
        return EMPTY_DB.prepare(
          `INSERT OR REPLACE INTO ${table} (${columns.join()}) VALUES (${columns.map(() => "?").join()})`,
        ).bind(...Object.values(row));
      }),
    ),
  );

  await applyD1Migrations(EMPTY_DB, TEST_MIGRATIONS);

  for (const [table, rows] of Object.entries(ROWS)) {
    const { results } = await EMPTY_DB.prepare(`SELECT * FROM ${table}`).all();
    // 列と行が増えるのはよい
    expect(results, table).toEqual(
      expect.arrayContaining(rows.map((row) => expect.objectContaining(row))),
    );
  }
});
