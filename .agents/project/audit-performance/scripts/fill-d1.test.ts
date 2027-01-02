import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, onTestFinished } from "vitest";
import { fillD1 } from "./fill-d1.ts";

it("手元の D1 に、メモを入れる", () => {
  const state = mkdtempSync(join(tmpdir(), "fill-d1-"));
  onTestFinished(() => rmSync(state, { recursive: true }));
  mkdirSync(join(state, "v3/d1"), { recursive: true });
  const d1 = new DatabaseSync(join(state, "v3/d1/a.sqlite"));
  for (const file of readdirSync("migrations")
    .filter((name) => name.endsWith(".sql"))
    .toSorted())
    d1.exec(readFileSync(`migrations/${file}`, "utf8"));
  const { memos } = fillD1(20, 0, state);
  expect(d1.prepare("SELECT count(*) AS n FROM memos").get()!.n).toBe(memos.length);
  d1.close();
});
