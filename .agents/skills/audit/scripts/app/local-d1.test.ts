import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openD1, restoreD1, saveD1 } from "./local-d1.ts";

let folder: string;
let state: string;

// 手元の D1 と同じ置き方で、控えの metadata.sqlite と、中身のファイルを作る
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "local-d1-test-"));
  state = join(folder, "state");
  const files = join(state, "v3/d1/miniflare-D1DatabaseObject");
  mkdirSync(files, { recursive: true });
  new DatabaseSync(join(files, "metadata.sqlite")).close();
  const d1 = new DatabaseSync(join(files, "abc.sqlite"));
  d1.exec("CREATE TABLE memos (body TEXT)");
  d1.exec("INSERT INTO memos VALUES ('a')");
  d1.close();
});

afterEach(() => rmSync(folder, { recursive: true }));

function add(body: string) {
  const d1 = openD1(state);
  d1.prepare("INSERT INTO memos VALUES (?)").run(body);
  d1.close();
}

function stored(): unknown[] {
  const d1 = openD1(state);
  const rows = d1.prepare("SELECT body FROM memos").all();
  d1.close();
  return rows.map(({ body }) => body);
}

it("写した時の中身に戻す(写した後に足したものは消える)", () => {
  const copy = join(folder, "copy");
  saveD1(copy, state);
  add("b");
  restoreD1(copy, state);
  expect(stored()).toEqual(["a"]);
});

it("写す先と戻す先に、前のファイルを残さない", () => {
  const copy = join(folder, "copy");
  mkdirSync(copy);
  new DatabaseSync(join(copy, "old.sqlite")).close();
  saveD1(copy, state);
  new DatabaseSync(join(state, "v3/d1/new.sqlite")).close();
  restoreD1(copy, state);
  expect(stored()).toEqual(["a"]);
});

it("写す D1 がなければ、前の写しを消さずに止まる", () => {
  const copy = join(folder, "copy");
  saveD1(copy, state);
  expect(() => saveD1(copy, join(folder, "none"))).toThrow("Expected one local D1");
  restoreD1(copy, state);
  expect(stored()).toEqual(["a"]);
});

it("写しがなければ、今の中身を消さずに止まる", () => {
  expect(() => restoreD1(join(folder, "none"), state)).toThrow("No copy in ");
  expect(stored()).toEqual(["a"]);
});

it("D1 が2つあれば、どちらかを選ばずに止まる", () => {
  new DatabaseSync(join(state, "v3/d1/miniflare-D1DatabaseObject/def.sqlite")).close();
  expect(() => openD1(state)).toThrow(/^Expected one local D1 .*: 2$/);
});

it("D1 がなければ、空のものを作らずに止まる", () => {
  expect(() => openD1(join(folder, "none"))).toThrow("Expected one local D1");
});
