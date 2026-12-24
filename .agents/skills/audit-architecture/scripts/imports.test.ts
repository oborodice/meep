import { describe, expect, it } from "vitest";
import { exportsOf, readImports } from "./imports.ts";
import { repository } from "./test/repository.ts";

// src/a/a.ts にこの1行があるときの、その import。ほかに files がある
function importIn(line: string, files: string[] = []) {
  const texts = Object.fromEntries(files.map((path) => [path, ""]));
  const { readFile } = repository({ ...texts, "src/a/a.ts": line });
  return readImports(["src/a/a.ts", ...files], readFile);
}

describe("何を読み込むか", () => {
  it.each([
    ['import { x, y as z } from "p";', ["x", "y"], false],
    ['import x from "p";', ["default"], false],
    ['import x, { y } from "p";', ["default", "y"], false],
    ['import * as x from "p";', ["*"], false],
    ['import "p";', ["*"], false],
    ['import type { x } from "p";', ["x"], true],
    ['import type * as x from "p";', ["*"], true],
    ['import { type x, type y } from "p";', ["x", "y"], true],
    ['import { type x, y } from "p";', ["x", "y"], false],
    ['import x, { type y } from "p";', ["default", "y"], false],
    ['export { x as y } from "p";', ["x"], false],
    ['export * from "p";', ["*"], false],
    ['export type { x } from "p";', ["x"], true],
    ['const x = () => import("p");', ["*"], false],
    ['let x: typeof import("p").default;', ["*"], true],
  ])("%s", (line, names, types) => {
    expect(importIn(line)).toEqual([{ from: "src/a/a.ts", package: "p", names, types }]);
  });
});

it.each(["const x = 1; export { x };", "const x = (p: string) => import(p);"])(
  "行き先を書いていない %s は、読み込みに数えない",
  (line) => {
    expect(importIn(line)).toEqual([]);
  },
);

describe("どこから読み込むか", () => {
  it.each([
    ["./b", "src/a/b.ts"],
    ["./b.ts", "src/a/b.ts"],
    ["../c.svelte", "src/c.svelte.ts"],
    ["../D.svelte", "src/D.svelte"],
    ["../e", "src/e/index.ts"],
    ["#shared/f", "shared/f.ts"],
  ])("%s は、%s", (specifier, file) => {
    expect(importIn(`import "${specifier}";`, [file])).toMatchObject([{ file }]);
  });

  it("コードでないファイルは、書いてある道のりのまま返す", () => {
    expect(importIn('import "../app.css";')).toMatchObject([{ file: "src/app.css" }]);
  });

  it.each([
    ["p/sub/path", "p"],
    ["@scope/p/sub", "@scope/p"],
    ["node:fs", "node:fs"],
  ])("%s は、パッケージ %s", (specifier, name) => {
    expect(importIn(`import "${specifier}";`)).toMatchObject([{ package: name }]);
  });
});

it("外に出す名前を、書き方によらずに拾う", () => {
  const { readFile } = repository({
    "a.ts": `const hidden = 1;
export const a = 1, b = 2;
export function c() {}
export async function d() {}
export class E {}
export type F = 1;
export interface G {}
export { hidden as h };
export default hidden;`,
    "b.ts": "export default function named() {}",
    "C.svelte":
      '<script module lang="ts">\nexport const m = 1;\n</script>\n<script>\nexport function called() {}\n</script>',
  });
  expect(exportsOf("a.ts", readFile)).toEqual(["a", "b", "c", "d", "E", "F", "G", "h", "default"]);
  expect(exportsOf("b.ts", readFile)).toEqual(["default"]);
  expect(exportsOf("C.svelte", readFile)).toEqual(["m"]);
});
