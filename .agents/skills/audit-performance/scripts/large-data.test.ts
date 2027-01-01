import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { DAY_MS } from "#shared/time";
import {
  DAYS_TO_FIRST_EXPIRY,
  dataOf,
  FEW,
  lastSeq,
  MANY,
  statementsFor,
  TRASH_DAYS,
} from "./large-data.ts";

const NOW = 1_800_000_000_000;

// 本物のマイグレーションで作った、空のデータベース
function database(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync("migrations")
    .filter((name) => name.endsWith(".sql"))
    .toSorted())
    db.exec(readFileSync(`migrations/${file}`, "utf8"));
  return db;
}

function fill(db: DatabaseSync, memos: number) {
  const data = dataOf(memos, NOW);
  for (const [sql, value] of statementsFor(data))
    db.prepare(sql).run(...(value === undefined ? [] : [value]));
  return data;
}

const count = (db: DatabaseSync, where: string) =>
  db.prepare(`SELECT count(*) AS n FROM memos WHERE ${where}`).get()!.n;

it("今あるメモを頼んだ数だけ入れ、ゴミ箱のものと削除したものを、その20分の1ずつ加える", () => {
  const db = database();
  fill(db, 1000);
  expect(count(db, "deleted_at IS NULL AND trashed_at IS NULL")).toBe(1000);
  expect(count(db, "deleted_at IS NULL AND trashed_at IS NOT NULL")).toBe(50);
  expect(count(db, "deleted_at IS NOT NULL")).toBe(50);
});

it("多い方は、.agents/project/criteria/performance.md の large Meep の通りの長さ・画像の数にする", () => {
  const live = dataOf(MANY, NOW).memos.slice(0, MANY);
  const letters = live.reduce((sum, { body }) => sum + String(body).length, 0);
  expect(letters / MANY).toBe(500);
  const images = live.flatMap(({ images }) => JSON.parse(String(images)) as unknown[]);
  expect(images).toHaveLength(2000);
});

it("本文は、本物の日本語と同じくらいに縮む", () => {
  const text = dataOf(1000, NOW)
    .memos.map(({ body }) => body)
    .join("");
  const share = gzipSync(text).length / Buffer.byteLength(text);
  // 本物の文(百科事典・小説・短い例文)は、0.35〜0.36
  expect(share).toBeGreaterThan(0.32);
  expect(share).toBeLessThan(0.38);
});

it("メモの半分を、10のカテゴリに同じ数ずつ入れる", () => {
  const db = database();
  fill(db, 1000);
  const groups = db
    .prepare(
      `SELECT count(*) AS n FROM memos JOIN categories ON categories.id = category_id
       WHERE trashed_at IS NULL GROUP BY category_id`,
    )
    .all();
  expect(groups.map(({ n }) => n)).toEqual(Array.from({ length: 10 }, () => 50));
});

it("削除の印だけの行には、本文も画像も残さない", () => {
  const db = database();
  fill(db, 1000);
  expect(count(db, "deleted_at IS NOT NULL AND (body <> '' OR images <> '[]')")).toBe(0);
});

it.each([FEW, MANY])(
  "%i件のとき、ゴミ箱の期限は、決めた日から毎日来る。今日はまだ来ない",
  (memos) => {
    const db = database();
    fill(db, memos);
    const expiresIn = (days: number) =>
      count(db, `deleted_at IS NULL AND trashed_at = ${NOW + (days - TRASH_DAYS) * DAY_MS}`);
    expect(count(db, `trashed_at <= ${NOW - TRASH_DAYS * DAY_MS}`)).toBe(0);
    for (let n = 0; n < 10; n++) expect(expiresIn(DAYS_TO_FIRST_EXPIRY + n)).toBeGreaterThan(0);
  },
);

it("数え始め(counters)を、入れた中で一番新しい番号にする", () => {
  const db = database();
  const last = lastSeq(fill(db, 100));
  expect(db.prepare("SELECT max(seq) AS last FROM memos").get()!.last).toBe(last);
  expect(db.prepare("SELECT value FROM counters").all()).toEqual([{ value: last }]);
});

it("入れ直すと、前のデータと、使ううちに増えたものは残らない。サインインした端末は残る", () => {
  const db = database();
  fill(db, 1000);
  db.exec("INSERT INTO devices VALUES ('d', 'hash', 'agent', 1, 1)");
  fill(db, 100);
  expect(count(db, "deleted_at IS NULL AND trashed_at IS NULL")).toBe(100);
  expect(db.prepare("SELECT count(*) AS n FROM devices").get()!.n).toBe(1);
});

it("何度作っても同じ中身になる(時刻を除く)", () => {
  expect(dataOf(100, NOW)).toEqual(dataOf(100, NOW));
});
