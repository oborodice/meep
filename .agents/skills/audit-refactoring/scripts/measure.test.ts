import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../../scripts/args.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { printedLines } from "../../audit/scripts/test/printed.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main, SHOWN } from "./measure.ts";

function run(code: Record<string, string>, outputs = {}): number {
  const { shell, readFile } = repository(code, outputs);
  return main([], shell, readFile);
}

// 見出し(初めの部分)の下の行。次の空の行まで
function under(title: string): string[] {
  const lines = printedLines();
  const start = lines.findIndex((line) => line.startsWith(title)) + 1;
  if (start === 0) throw new Error(`"${title}" was not printed`);
  return lines.slice(start, lines.indexOf("", start));
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("ファイルを、変えたコミットの多いものから並べる。テストと、もうないファイルは除く", () => {
  const code = { "once.ts": "", "never.ts": "", "often.ts": "", "a.test.ts": "" };
  run(code, {
    "git log --format= --name-only": "often.ts\ngone.ts\na.test.ts\n\noften.ts\ngone.ts\nonce.ts",
  });
  expect(under("Files changed")).toEqual(["2 often.ts", "1 once.ts", "0 never.ts"]);
});

it("ファイルを、コメントと空の行を除いた行の数で、大きいものから並べる。テストは除く", () => {
  const code = {
    "small.ts": "// a\n// b\n\nconst a = 1;\n",
    "large.svelte": "<script>\n  let a = 1;\n</script>\n\n<!-- b -->\n<p>{a}</p>\n",
    "large.test.ts": "a;\nb;\nc;\nd;\ne;",
  };
  expect(run(code)).toBe(0);
  expect(under("Largest files")).toEqual(["4 large.svelte", "1 small.ts"]);
});

it("関数を、置いた所から取った名前と並べる。マークアップの中の関数も入る", () => {
  run({
    "a.ts": [
      "function declared() {\n  a;\n  b;\n  c;\n  d;\n  e;\n}",
      "const held = () => {\n  // x\n  a;\n  b;\n  c;\n  d;\n};",
      "const o = {\n  method() {\n    a;\n    b;\n    c;\n  },\n};",
      "list.map((x) => {\n  a;\n  b;\n});",
    ].join("\n"),
    "B.svelte": "<button onclick={() => {\n  a;\n}}>b</button>",
  });
  expect(under("Longest functions")).toEqual([
    "7 a.ts:1 declared",
    "6 a.ts:8 held",
    "5 a.ts:16 method",
    "4 a.ts:22 (given to map)",
    "3 B.svelte:1 (no name)",
  ]);
});

it("長い関数は、大きいものから決まった数だけ出す", () => {
  const code = Array.from(
    { length: SHOWN + 1 },
    (_, i) => `function f${i}() {${"\na;".repeat(i)}\n}`,
  );
  run({ "a.ts": code.join("\n") });
  const names = under("Longest functions").map((line) => line.split(" ").at(-1));
  expect(names).toEqual(Array.from({ length: SHOWN }, (_, i) => `f${SHOWN - i}`));
});

it("本体を持っていても、クラスと繰り返しは、関数に数えない", () => {
  run({ "a.ts": "class A {\n  b() {}\n}\nfor (const c of d) {\n  e;\n}" });
  expect(under("Longest functions")).toEqual(["1 a.ts:2 b"]);
});

it("何に渡したか分からない関数も、渡したものとして出す", () => {
  run({ "a.ts": "f()(() => {});" });
  expect(under("Longest functions")).toEqual(["1 a.ts:1 (given to a call)"]);
});

it("3つより多い引数と、真偽の引数(型・既定値のどちらでも)を出す", () => {
  run({ "a.ts": "function f(a, b, c, d) {}\nfunction g(a: boolean, b = false, c = 1) {}" });
  expect(under("More than 3 parameters")).toEqual(["4 a.ts:1 f"]);
  expect(under("Boolean parameters")).toEqual(["a.ts:2 g(a)", "a.ts:2 g(b)"]);
});

it("3つ以上重なった分かれ道・繰り返しを出す。else if は深くせず、中の関数は、その関数で数える", () => {
  run({
    "a.ts": [
      "function deep() { for (const a of b) { if (a) { try { c(); } catch {} } } }",
      "function chain() { if (a) b(); else if (c) d(); else if (e) f(); else if (g) h(); }",
      "function outer() { if (a) { if (b) { c(() => { if (d) e(); }); } } }",
    ].join("\n"),
  });
  expect(under("Branches, loops")).toEqual(["3 a.ts:1 deep"]);
});

it("読めないコードがあれば、どのファイルかを出して 1 で終わる", () => {
  expect(run({ "broken.ts": "const = ;" })).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("broken.ts"));
});

it("引数があれば、使い方を出す", () => {
  expect(main(["a.ts"], fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
