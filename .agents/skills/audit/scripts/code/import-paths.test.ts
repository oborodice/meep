import { expect, it } from "vitest";
import { repository } from "../test/repository.ts";
import { importedPathIn } from "./import-paths.ts";

// src/a/a.ts に書いた specifier の行き先。file のほかに、settings のファイルがある
const pathOf = (specifier: string, file: string, settings: Record<string, string> = {}) =>
  importedPathIn(new Set([file]), repository(settings).readFile)("src/a/a.ts", specifier);

it.each([
  ["./b", "src/a/b.ts"],
  ["./b.ts", "src/a/b.ts"],
  ["../c.svelte", "src/c.svelte.ts"],
  ["../D.svelte", "src/D.svelte"],
  ["../e", "src/e/index.ts"],
  ["./f", "src/a/f.jsx"],
  ["./", "src/a/index.js"],
  ["../../", "index.js"],
  ["./j", "src/a/j.mts"],
  ["./k", "src/a/k.mjs"],
  ["../g", "src/g/index.js"],
  ["./h.js", "src/a/h.ts"],
  ["./i.js", "src/a/i.tsx"],
])("import の %s は、%s を指す", (specifier, file) => {
  expect(pathOf(specifier, file)).toBe(file);
});

it("コードでないファイルへの import は書いてある道のりのまま、パッケージは undefined を返す", () => {
  expect(pathOf("../app.css", "src/b.ts")).toBe("src/app.css");
  expect(pathOf("svelte", "src/b.ts")).toBeUndefined();
});

const PACKAGE = {
  "package.json":
    '{ "imports": { "#s/*": "./shared/*.ts", "#one": "./one.js", "#p": "p", "#many": { "default": "./p.ts" } } }',
};

it.each([
  ["#s/f", "shared/f.ts"],
  ["#one", "one.js"],
])("package.json の imports にある %s は、%s を指す", (specifier, file) => {
  expect(pathOf(specifier, file, PACKAGE)).toBe(file);
  // ファイルがなければ、書いてある道のり
  expect(pathOf(specifier, "b.ts", PACKAGE)).toBe(file);
});

it("imports がパッケージを指す名前と、どこにもない名前は、undefined を返す", () => {
  expect(pathOf("#p", "p.ts", PACKAGE)).toBeUndefined();
  expect(pathOf("#many", "p.ts", PACKAGE)).toBeUndefined();
  expect(pathOf("#none/a", "none/a.ts", PACKAGE)).toBeUndefined();
});

it.each([
  ["@/f", "src/f.ts"],
  ["@/f", "gen/f.ts"],
])("コメントのある tsconfig.json の paths から、%s の %s を見つける", (specifier, file) => {
  const text = `{
  // "paths": {}
  "compilerOptions": { "paths": { "@/*": ["./src/*", "./gen/*"], /* ほか */ "*": ["./types/*"] }, },
}`;
  expect(pathOf(specifier, file, { "tsconfig.json": text })).toBe(file);
  // 何にでも合う名前(*)があっても、ファイルのないものは、パッケージ
  expect(pathOf("svelte", file, { "tsconfig.json": text })).toBeUndefined();
});

it("baseUrl からの名前は、paths の後に試し、# で始まる名前には使わない", () => {
  const settings = {
    ...PACKAGE,
    "tsconfig.json": '{ "compilerOptions": { "baseUrl": "./src", "paths": { "@/*": ["lib/*"] } } }',
  };
  const { readFile } = repository(settings);
  const importedPath = importedPathIn(new Set(["src/@/a.ts", "src/lib/a.ts"]), readFile);
  expect(importedPath("src/b.ts", "@/a")).toBe("src/lib/a.ts");
  expect(importedPath("src/b.ts", "#p")).toBeUndefined();
});

it("paths の行き先は、baseUrl から始まる", () => {
  const text = '{ "compilerOptions": { "baseUrl": "./src", "paths": { "~/*": ["lib/*"] } } }';
  expect(pathOf("~/f", "src/lib/f.ts", { "tsconfig.json": text })).toBe("src/lib/f.ts");
  expect(pathOf("lib/f", "src/lib/f.ts", { "tsconfig.json": text })).toBe("src/lib/f.ts");
});
