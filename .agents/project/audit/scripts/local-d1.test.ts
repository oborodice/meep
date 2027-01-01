import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, onTestFinished } from "vitest";
import { appliedMigrations, openD1 } from "./local-d1.ts";

// names のデータベースのある、手元のデータの置き場所
function stateWith(...names: string[]): string {
  const state = mkdtempSync(join(tmpdir(), "local-d1-"));
  onTestFinished(() => rmSync(state, { recursive: true }));
  if (names.length > 0) mkdirSync(join(state, "v3/d1/x"), { recursive: true });
  for (const name of names) {
    const d1 = new DatabaseSync(join(state, "v3/d1/x", name));
    d1.exec(
      "CREATE TABLE d1_migrations (id, name); INSERT INTO d1_migrations VALUES (2, 'b'), (1, 'a')",
    );
    d1.close();
  }
  return state;
}

it("当てたマイグレーションを、当てた順に返す。D1 を動かす側の控えは見ない", () => {
  expect(appliedMigrations(stateWith("one.sqlite", "metadata.sqlite"))).toEqual(["a", "b"]);
});

it.each([[[]], [["one.sqlite", "two.sqlite"]]])(
  "D1 が1つでなければ(%j)、数を言って投げる",
  (names) => {
    expect(() => openD1(stateWith(...names))).toThrow(`: ${names.length}`);
  },
);
