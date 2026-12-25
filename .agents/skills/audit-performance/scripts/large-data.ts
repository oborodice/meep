// 測るときに入れるデータ。いつも同じものを作り、前の回・ほかの担当の回と比べられるようにする。
// worker/ のテスト(server-usage.worker.ts)でも動くため、Node.js の機能は使わない
import { DAY_MS, MINUTE_MS } from "#shared/time";

// 数年使った Meep(audit-operations/SKILL.md の「A large Meep」と同じ)のメモの数と、比べる相手の、使い始めた Meep のメモの数。
// 少ない方も、一度に出す数(IncrementalList.svelte の STEP)の4倍にして、続きを3回出す動きを測れるようにする
export const MANY = 10_000;
export const FEW = 200;

// 1つのメモの長さ(文字)。短いメモと長いメモが混ざり、平均が500になる
const LENGTHS = [40, 160, 500, 1300];
const WITH_IMAGE = 5; // 何件に1件、画像を付けるか
const CATEGORIES = 10;
const PER_TRASHED = 20; // 何件に1件、ゴミ箱と、削除の印だけの行を足すか
// ゴミ箱の期限。shared/memo.ts の TRASH_DAYS と同じ(あちらは、Node.js から直に読み込めないため、書き写す)
export const TRASH_DAYS = 30;
// 初めてゴミ箱の期限が来る日。この日から、続けて毎日期限が来る(少ないときも、10日の間、1件ずつ)
export const DAYS_TO_FIRST_EXPIRY = 2;
const OLDEST_TRASHED_DAYS = TRASH_DAYS - DAYS_TO_FIRST_EXPIRY;
const SENTENCE = "牛乳と卵を買って、帰りに郵便局へ寄る。";
const LINK = "https://example.com/recipes/";

const id = (kind: number, i: number) =>
  `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
export const memoId = (i: number) => id(1, i);
export const categoryId = (i: number) => id(2, i);
export const imageId = (i: number) => id(3, i);
// これより後の番号は、dataOf が使わない
export const FIRST_NOT_USED = 1_000_000;

function bodyOf(i: number): string {
  const length = LENGTHS[i % LENGTHS.length]!;
  const line = SENTENCE.repeat(2);
  const text = `メモ${i}\n${LINK}${i}\n${`${line}\n`.repeat(Math.ceil(length / line.length))}`;
  return text.slice(0, length);
}

// ゴミ箱に入れてからの日数。古いものから1日に1件ずつ置き、今日入れたものまで来たら、また古いものから置く
const trashedDays = (i: number) => OLDEST_TRASHED_DAYS - (i % (OLDEST_TRASHED_DAYS + 1));

export type Row = Record<string, string | number | null>;

// memos 件のメモと、その20分の1ずつの、ゴミ箱のメモ・削除の印だけの行、カテゴリ。0番が一番新しい
export function dataOf(memos: number, now: number): { memos: Row[]; categories: Row[] } {
  const extra = Math.floor(memos / PER_TRASHED);
  const total = memos + extra * 2;
  const row = (i: number): Row => {
    const deleted = i >= memos + extra;
    const createdAt = now - (i + 1) * MINUTE_MS;
    const image = { id: imageId(i), width: 1600, height: 1200, type: "image/webp" };
    return {
      id: memoId(i),
      body: deleted ? "" : bodyOf(i),
      created_at: createdAt,
      updated_at: createdAt,
      trashed_at: i < memos ? null : now - trashedDays(i - memos) * DAY_MS,
      category_id: i % 2 === 0 ? categoryId((i / 2) % CATEGORIES) : null,
      images: JSON.stringify(i % WITH_IMAGE === 0 && !deleted ? [image] : []),
      deleted_at: deleted ? now : null,
      seq: CATEGORIES + total - i,
    };
  };
  const category = (i: number): Row => ({
    id: categoryId(i),
    name: `カテゴリ${i}`,
    position: i,
    created_at: now,
    updated_at: now,
    seq: i + 1,
  });
  return {
    memos: Array.from({ length: total }, (_, i) => row(i)),
    categories: Array.from({ length: CATEGORIES }, (_, i) => category(i)),
  };
}

// 1つの文で入れる行の数。値1つの上限(D1 の行と同じ2MB)に、一番長い本文でも余裕で収まる
const CHUNK = 200;

// 入れた後の、サーバの一番新しい番号(seq)
export const lastSeq = ({ memos, categories }: ReturnType<typeof dataOf>): number =>
  memos.length + categories.length;

// 前のデータを消してから入れる文と、その値。サインインした端末の行は残す
export function statementsFor(data: ReturnType<typeof dataOf>): [sql: string, value?: string][] {
  const insert = (table: "memos" | "categories"): [string, string][] => {
    const rows = data[table];
    const columns = Object.keys(rows[0]!);
    const values = columns.map((name) => `json_extract(value, '$.${name}')`).join(", ");
    const sql = `INSERT INTO ${table} (${columns.join(", ")}) SELECT ${values} FROM json_each(?1)`;
    return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => [
      sql,
      JSON.stringify(rows.slice(i * CHUNK, (i + 1) * CHUNK)),
    ]);
  };
  return [
    ["DELETE FROM memos"],
    ["DELETE FROM categories"],
    ...insert("categories"),
    ...insert("memos"),
    [`UPDATE counters SET value = ${lastSeq(data)}`],
  ];
}
