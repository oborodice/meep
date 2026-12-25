import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "./db-check.ts";
import { fakeShell } from "./test/fake-shell.ts";

const UP_TO_DATE = "5 tables\n\nNo schema changes, nothing to migrate 😴\n";

let dir: string;
let checkout: string;
let generate: string;
// index から取り出したことにする、揃ったマイグレーション2つ
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  dir = mkdtempSync(join(tmpdir(), "db-check-test-"));
  checkout = `git checkout-index --all --prefix=${dir}/`;
  generate = `(${dir}) drizzle-kit generate`;
  mkdirSync(join(dir, "migrations/meta"), { recursive: true });
  record("0000_create", "0001_add");
  for (const file of ["0000_create.sql", "0001_add.sql"]) put(file);
  for (const file of ["meta/0000_snapshot.json", "meta/0001_snapshot.json"]) put(file);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const put = (file: string, content = "") => writeFileSync(join(dir, "migrations", file), content);
const remove = (file: string) => rmSync(join(dir, "migrations", file));
const record = (...tags: string[]) =>
  put("meta/_journal.json", JSON.stringify({ entries: tags.map((tag) => ({ tag })) }));
const shellWith = (output: string) => fakeShell([], { "drizzle-kit generate": output });

describe("main", () => {
  it("index を取り出したフォルダで drizzle-kit を動かし、足りないものがなければ通して、フォルダを消す", () => {
    const shell = shellWith(UP_TO_DATE);
    expect(main([], shell, () => dir)).toBe(0);
    expect(shell.ran).toEqual([checkout, generate]);
    expect(console.error).not.toHaveBeenCalled();
    expect(existsSync(dir)).toBe(false);
  });

  // drizzle-kit は、どれも 0 で終わる
  it.each([
    [
      "名前の変更かを聞けずに止まった",
      "5 tables\nError: Interactive prompts require a TTY terminal\n    at render10",
    ],
    ["マイグレーションを作った", "[✓] Your SQL migration file ➜ migrations/0002_a.sql 🚀"],
    ["何も言わずに終わった", ""],
  ])("drizzle-kit が%sなら、その出力と直し方を出して 1 で終わり、フォルダを消す", (_, output) => {
    expect(main([], shellWith(`${output}\n`), () => dir)).toBe(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`${output}\n\nThe staged migrations/ don't match`),
    );
    expect(existsSync(dir)).toBe(false);
  });

  it.each([
    ["SQL がない", () => remove("0001_add.sql"), ["0001_add.sql is missing"]],
    [
      "途中のスナップショットがない",
      () => remove("meta/0000_snapshot.json"),
      ["meta/0000_snapshot.json is missing"],
    ],
    [
      "記録だけがない",
      () => record("0000_create"),
      [
        "0001_add.sql is not in meta/_journal.json",
        "meta/0001_snapshot.json is not in meta/_journal.json",
      ],
    ],
    [
      "SQL の名前が記録と違う",
      () => record("0000_create", "0001_other"),
      ["0001_other.sql is missing", "0001_add.sql is not in meta/_journal.json"],
    ],
  ])("%sなら、drizzle-kit を動かさずに、そのファイルを挙げて 1 で終わる", (_, change, lines) => {
    change();
    const shell = shellWith(UP_TO_DATE);
    expect(main([], shell, () => dir)).toBe(1);
    expect(shell.ran).toEqual([checkout]);
    expect(console.error).toHaveBeenCalledWith(
      ["In migrations/, as staged:", ...lines.map((line) => `  ${line}`)].join("\n"),
    );
  });

  it("drizzle-kit を動かせなければ、マイグレーションのせいにせずに、そう言って 1 で終わる", () => {
    expect(main([], fakeShell(["drizzle-kit generate"]), () => dir)).toBe(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith("Failed: drizzle-kit generate");
  });

  it("index を取り出せなければ、理由を出して 1 で終わる", () => {
    expect(main([], fakeShell([checkout]), () => dir)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(`failed: ${checkout}`);
  });

  it.each([[["worker/schema.ts"]], [["--all"]]])(
    "引数が %j なら、何も動かさずに、使い方を出して 2 で終わる",
    (args) => {
      const shell = fakeShell([]);
      expect(main(args, shell, () => dir)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: npm run db:check"),
      );
    },
  );
});
