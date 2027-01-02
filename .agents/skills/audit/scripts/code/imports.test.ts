import { describe, expect, it } from "vitest";
import { repository } from "../test/repository.ts";
import { exportsOf, readImports } from "./imports.ts";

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
    ["const x = () => import(`p`);", ["*"], false],
    ['const { x } = require("p");', ["*"], false],
    ['let x: typeof import("p").default;', ["*"], true],
  ])("%s", (line, names, types) => {
    expect(importIn(line)).toEqual([{ from: "src/a/a.ts", package: "p", names, types }]);
  });
});

it("部品では、2つの <script> とマークアップのどれからも読む", () => {
  const { readFile } = repository({
    "A.svelte": `<script module lang="ts">
import "a";
</script>
<script lang="ts">
let x: import("b").X;
</script>
{#await import("c")}{/await}`,
  });
  expect(readImports(["A.svelte"], readFile)).toMatchObject([
    { package: "a", types: false },
    { package: "b", types: true },
    { package: "c", types: false },
  ]);
});

it.each([
  "const x = 1; export { x };",
  "const x = (p: string) => import(p);",
  "require(p); load.require();",
  "const x = (p: string) => import(`./${p}`);",
])("行き先を書いていない %s は、読み込みに数えない", (line) => {
  expect(importIn(line)).toEqual([]);
});

describe("どこから読み込むか", () => {
  it("リポジトリのファイルなら、その道のり", () => {
    expect(importIn('import "./b";', ["src/a/b.ts"])).toMatchObject([{ file: "src/a/b.ts" }]);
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
