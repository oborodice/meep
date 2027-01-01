import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { printedUnder } from "../../audit/scripts/test/printed.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main, MAX_SHOWN } from "./spots.ts";

function run(code: Record<string, string>): number {
  const { shell, readFile } = repository(code);
  return main([], shell, readFile);
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("型を言い切る所と any を出す。as const と satisfies は出さない。テストは除く", () => {
  const code = {
    "a.ts": "a as B;\nb!;\nlet c: any;\nconst d = [1] as const;\ne satisfies F;",
    "a.test.ts": "a as B;",
  };
  expect(run(code)).toBe(0);
  expect(printedUnder("Types asserted or any")).toEqual([
    "a.ts:1 a as B",
    "a.ts:2 b!",
    "a.ts:3 any",
  ]);
});

it("コメントで確かめを止めた所と、書き終えていない印を出す。文字列の中のものは出さない", () => {
  run({
    "a.ts":
      "// @ts-expect-error b\n/* c\n   TODO: d */\n/* oxlint-disable e */\n// @ts-nocheck\n// eslint-disable-line g\n// FIXME h\nconst f = '@ts-ignore TODO';",
    "B.svelte": "<!-- svelte-ignore f -->\n<p>TODO</p>",
  });
  expect(printedUnder("Checks turned off")).toEqual([
    "a.ts:1 @ts-expect-error",
    "a.ts:4 oxlint-disable e */",
    "a.ts:5 @ts-nocheck",
    "a.ts:6 eslint-disable-line g",
    "B.svelte:1 svelte-ignore f -->",
  ]);
  expect(printedUnder("Notes of unfinished work")).toEqual(["a.ts:3 TODO: d */", "a.ts:7 FIXME h"]);
});

it("名前のない数を出す。定数・名前付きの値・小さい数・HTTP のステータスは出さない", () => {
  run({
    "a.ts": [
      "const LIMIT = 10 * 60;",
      "const options = { size: 30 };",
      "function f() { return wait(40) + 1 + g(404); }",
      "function h() { const i = 50; return j({ wait: 60, i }); }",
    ].join("\n"),
  });
  expect(printedUnder("Numbers without a name")).toEqual(["a.ts:3 40", "a.ts:4 50"]);
});

it("1つのファイルに3回以上書いた文字列を、行と並べて出す。型にある文字列・記号だけの文字列・import は出さない", () => {
  run({
    "a.ts": [
      'type Kind = "typed" | "other";',
      'f("key"); f("typed"); f("twice");',
      'g("key"); g("typed"); g("twice");',
      'h("key"); h("typed");',
    ].join("\n"),
    "b.ts": 'f("twice"); f(", "); f(", "); f(", ");\nimport "./c";\nimport "./c";\nimport "./c";',
  });
  expect(printedUnder("Strings written 3 times or more in a file")).toEqual(['a.ts:2,3,4 "key"']);
});

it("true・false を渡す呼び出しを、1つずつ出す。Svelte の $state の初めの値は出さない", () => {
  run({ "a.ts": "f(true, false);\ng(b, true);\n$state(false);\nh({ i: true });\nnew J(false);" });
  expect(printedUnder("true or false as an argument")).toEqual([
    "a.ts:1 f(true, false)",
    "a.ts:2 g(b, true)",
    "a.ts:5 new J(false)",
  ]);
});

it("何行にもわたるコードは、1行にして出す。長ければ、決まった長さに縮める", () => {
  const args = "a,\n  ".repeat(MAX_SHOWN);
  const longest = `f(${"a".repeat(MAX_SHOWN - "f(, true)".length)}, true)`;
  run({ "a.ts": `f(${args}true);`, "b.ts": `${longest};` });
  expect(printedUnder("true or false as an argument")).toEqual([
    `a.ts:1 ${`f(${args.replace(/\s+/g, " ")}`.slice(0, MAX_SHOWN - 1)}…`,
    `b.ts:1 ${longest}`,
  ]);
});

it("読めないコードがあれば、理由を出して 1 で終わる", () => {
  expect(run({ "broken.ts": "const = ;" })).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("broken.ts"));
});

it("引数があれば、使い方を出す", () => {
  expect(main(["a.ts"], fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});

it("読めないファイルは、挙げて除き、残りを見る", () => {
  expect(run({ "a.ts": "", "broken.ts": "const = ;" })).toBe(0);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Left out: broken.ts"));
});
