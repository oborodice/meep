import { expect, it } from "vitest";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import {
  codeFiles,
  commonJsNote,
  foldersOf,
  isCode,
  isTest,
  lineAt,
  readCode,
  readIfThere,
} from "./code-files.ts";

const LIST = "git ls-files --cached --others --exclude-standard --deduplicate *.ts ";

it("コードのファイルに、テストとまだコミットしていないものは入り、型だけのもの(.d.ts)は入らない", () => {
  const shell = fakeShell([], {
    [LIST]: "src/a.ts\nsrc/a.test.ts\nsrc/b.d.ts\nsrc/C.svelte\nd.js",
  });
  expect(codeFiles(shell)).toEqual(["src/a.ts", "src/a.test.ts", "src/C.svelte", "d.js"]);
});

it("1つもなければ、何もない結果にせず、投げる", () => {
  expect(() => codeFiles(fakeShell([], { [LIST]: "" }))).toThrow("git lists no JavaScript");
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
  ["tests/setup.js", true],
  ["src/__tests__/a.js", true],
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

it("CommonJS で外に出すファイルがあれば、挙げる", () => {
  const sources = ["module.exports = { a };", "if (a) exports.b = 1;", "export const exports = 1;"];
  expect(commonJsNote(sources.map((source, i) => ({ path: `${i}.js`, source })))).toEqual([
    "(left out: the exports in CommonJS, and their parameters, of 0.js, 1.js)",
  ]);
  const typed = { path: "a.ts", source: 'const text = "module.exports = 1";' };
  expect(commonJsNote([typed])).toEqual([]);
});

it("文字のある行を、1から数える", () => {
  expect(["a", "c"].map((letter) => lineAt("ab\ncd", "ab\ncd".indexOf(letter)))).toEqual([1, 2]);
});
