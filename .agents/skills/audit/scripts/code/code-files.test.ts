import { expect, it } from "vitest";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import {
  codeFiles,
  foldersOf,
  importedPath,
  isCode,
  isTest,
  lineAt,
  readCode,
  readIfThere,
} from "./code-files.ts";

const LIST = "git ls-files --cached --others --exclude-standard --deduplicate *.ts *.svelte";

it("コードのファイルに、テストとまだコミットしていないものは入り、型だけのもの(.d.ts)は入らない", () => {
  const shell = fakeShell([], { [LIST]: "src/a.ts\nsrc/a.test.ts\nsrc/b.d.ts\nsrc/C.svelte" });
  expect(codeFiles(shell)).toEqual(["src/a.ts", "src/a.test.ts", "src/C.svelte"]);
});

it("1つもなければ、何もない結果にせず、投げる", () => {
  expect(() => codeFiles(fakeShell([], { [LIST]: "" }))).toThrow("git lists no *.ts or *.svelte");
});

it("ないファイルは undefined にし、あるのに読めなければ投げる", () => {
  const failing = (code: string) => () => {
    throw Object.assign(new Error(code), { code });
  };
  expect(readIfThere(() => "", "a.ts")).toBe("");
  expect(readIfThere(failing("ENOENT"), "a.ts")).toBeUndefined();
  expect(() => readIfThere(failing("EACCES"), "a.ts")).toThrow("EACCES");
});

it.each([
  ["a.ts", true],
  ["a.mjs", true],
  ["a.tsx", true],
  ["A.svelte", true],
  ["a.d.ts", false],
  ["a.json", false],
  ["a.py", false],
])("%s がコードかは %s", (path, expected) => {
  expect(isCode(path)).toBe(expected);
});

it.each([
  ["src/a.spec.mjs", true],
  ["src/a.test.tsx", true],
  ["src/a.test.ts", true],
  ["src/a.browser.test.ts", true],
  ["src/test/gate.ts", true],
  ["test/setup.ts", true],
  ["src/a.ts", false],
  ["src/latest/a.ts", false],
  ["src/test.ts", false],
])("%s がテストかは %s", (path, expected) => {
  expect(isTest(path)).toBe(expected);
});

it("フォルダごとに、直接あるコードのファイルを数える。テストとその道具、コードでないもの、下のフォルダのものは数えない", () => {
  const code = ["src/a.ts", "src/B.svelte", "src/c/d.ts", "vite.config.ts"];
  const others = ["src/a.test.ts", "src/test/gate.ts", "src/app.css", "src/c/e.d.ts", ""];
  expect(foldersOf([...others, ...code])).toEqual([
    { path: "src", files: 2 },
    { path: "src/c", files: 1 },
    { path: ".", files: 1 },
  ]);
});

it("コードのファイルを、中身と並べて返す", () => {
  const shell = fakeShell([], { [LIST]: "src/a.ts\nsrc/C.svelte" });
  expect(readCode(shell, (path) => `in ${path}`)).toEqual([
    { path: "src/a.ts", source: "in src/a.ts" },
    { path: "src/C.svelte", source: "in src/C.svelte" },
  ]);
});

it("文字のある行を、1から数える", () => {
  expect(["a", "c"].map((letter) => lineAt("ab\ncd", "ab\ncd".indexOf(letter)))).toEqual([1, 2]);
});

it.each([
  ["./b", "src/a/b.ts"],
  ["./b.ts", "src/a/b.ts"],
  ["../c.svelte", "src/c.svelte.ts"],
  ["../D.svelte", "src/D.svelte"],
  ["../e", "src/e/index.ts"],
  ["#shared/f", "shared/f.ts"],
])("import の %s は、%s を指す", (specifier, file) => {
  expect(importedPath("src/a/a.ts", specifier, new Set([file]))).toBe(file);
});

it("コードでないファイルへの import は書いてある道のりのまま、パッケージは undefined を返す", () => {
  expect(importedPath("src/a/a.ts", "../app.css", new Set())).toBe("src/app.css");
  expect(importedPath("src/a/a.ts", "svelte", new Set())).toBeUndefined();
});
