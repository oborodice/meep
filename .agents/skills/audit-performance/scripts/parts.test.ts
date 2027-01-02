import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { commandOf } from "../../working-rules/scripts/project.ts";
import { SETTINGS_FILE } from "../../working-rules/scripts/read-settings.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main, partOf, sizesOf } from "./parts.ts";

let output: string;
const served = () => ({ servedFiles: output });
beforeEach(() => {
  output = mkdtempSync(join(tmpdir(), "parts-test-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(output, { recursive: true, force: true }));

// 0〜3文字目は1つ目のファイル、4文字目からは2つ目のファイルから来た
const map = (sources: string[]) => ({
  version: 3 as const,
  file: "",
  sources,
  sourcesContent: [],
  names: [],
  mappings: "AAAA,ICAA",
  sourceRoot: "",
});

it.each([
  ["../../node_modules/zod/v4/core.js", "zod"],
  ["../../node_modules/@x/idb/build/index.js", "@x/idb"],
  ["../../node_modules/a/node_modules/b/i.js", "b"],
  ["../../../src/lib/memos/card/MemoCard.svelte", "src/lib/memos/card/"],
  ["../../../src/main.ts", "src/"],
  ["../../../shared/db.ts", "shared/"],
  ["lib/a.js", "lib/"],
  ["virtual:a", "(other)"],
  ["\0vite/preload-helper.js", "(other)"],
])("%j から来たものは %s とする", (source, part) => {
  expect(partOf(source)).toBe(part);
});

it("出力の文字を、元のファイルごとに数える", () => {
  const sizes = sizesOf("abcdefghij", new SourceMap(map(["src/a.ts", "node_modules/b/i.js"])));
  expect(Object.fromEntries(sizes)).toEqual({ "src/": 4, b: 6 });
});

it("ソースマップ付きでビルドし、届く JS ごとに、多い順に出す。小さいものはまとめる", () => {
  mkdirSync(join(output, "assets"));
  writeFileSync(join(output, "assets/a.js"), `abcd${"x".repeat(996)}`);
  const text = JSON.stringify(map(["src/a.ts", "node_modules/b/i.js"]));
  writeFileSync(join(output, "assets/a.js.map"), text);
  const shell = fakeShell([]);
  expect(main([], shell, served)).toBe(0);
  expect(shell.ran).toEqual([`${commandOf("vite")} build --sourcemap`]);
  const lines = String(vi.mocked(console.log).mock.lastCall![0]).split("\n");
  expect(lines.map((line) => line.trim().split(/ {2,}/))).toEqual([
    ["assets/a.js", "1000"],
    ["b", "996", "100%"],
    ["1 smaller", "4", "0%"],
  ]);
});

it("届くファイルのフォルダをプロジェクトが決めていなければ、ビルドせずに、そう言って失敗で終わる", () => {
  const shell = fakeShell([]);
  expect(main([], shell, () => ({}))).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringMatching(`^${SETTINGS_FILE} names no servedFiles, `),
  );
});

it("ソースマップのないファイルは、大きさだけを出す", () => {
  writeFileSync(join(output, "theme.js"), "abc");
  expect(main([], fakeShell([]), served)).toBe(0);
  expect(console.log).toHaveBeenCalledWith("theme.js  3  no source map");
});

it("JS が1つもなければ、成功にしない", () => {
  expect(main([], fakeShell([]), served)).toBe(1);
});

it("余計な引数を渡すと、使い方を出して止まる", () => {
  expect(main(["x"], fakeShell([]), served)).toBe(WRONG_ARGS);
});
