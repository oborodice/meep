import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { MIN_TOKENS, main } from "./repeats.ts";
import { repository } from "../test/repository.ts";

// 1行の語の数
const LINE_TOKENS = 7;
const lines = (count: number, name: string) =>
  Array.from({ length: count }, (_, i) => `${name}(${i}, "${name}");`);
const LINES = Math.ceil(MIN_TOKENS / LINE_TOKENS);
// 同じ形の並びを、ほかの形で挟む。行ごとに違う形にして、ずらしても同じ形が続かないようにする
const block = (name: string) =>
  lines(LINES, name)
    .map((line, i) => `${"!".repeat(i)}${line}`)
    .join("\n");

const imports = lines(LINES * 2, "a")
  .map((_, i) => `import { a${i} } from "a";`)
  .join("\n");

function run(code: Record<string, string>, args: string[] = []): string[] {
  const { shell, readFile } = repository(code);
  expect(main(args, shell, readFile)).toBe(0);
  return vi.mocked(console.log).mock.calls.map(([line]) => String(line));
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("1つのファイルの中で、名前や値だけが違う同じ形を、行と並べて出す", () => {
  const second = LINES + 2;
  expect(run({ "a.ts": `${block("one")}\nclass X {}\n${block("two")}` })).toEqual([
    expect.stringMatching(
      new RegExp(`^\\d+ tokens: a\\.ts:1-${LINES} and a\\.ts:${second}-${second + LINES - 1}$`),
    ),
    `1 repeats of ${MIN_TOKENS} tokens or more in 1 files`,
  ]);
});

it.each([
  ["決まった語が違う", { "a.ts": `${block("one")}\nclass X {}\n${block("void")}` }],
  ["短い", { "a.ts": "f(1);\nclass X {}\ng(2);\n" }],
  ["別のファイルにある", { "a.ts": block("one"), "b.ts": block("two") }],
  ["テストの", { "a.test.ts": `${block("one")}\nclass X {}\n${block("two")}` }],
  ["import の並びの", { "a.ts": imports }],
  [
    "部品の2つの <script> にある、import の並びの",
    { "A.svelte": `<script module>\n${imports}\n</script>\n<script>\n${imports}\n</script>` },
  ],
])("%sものは出さない", (_, code) => {
  expect(run(code)).toEqual([expect.stringMatching(/^0 repeats/)]);
});

it("import の前と後のコードは読む", () => {
  const code = `${block("one")}\nimport "a";\n${block("two")}`;
  expect(run({ "a.ts": code }).at(-1)).toMatch(/^1 repeats/);
});

it("同じ形の行が続くときは、重ならない2つに分けて出す", () => {
  const [first] = run({ "a.ts": lines(LINES * 2, "a").join("\n") });
  expect(first).toBe(
    `${LINES * LINE_TOKENS} tokens: a.ts:1-${LINES} and a.ts:${LINES + 1}-${LINES * 2}`,
  );
});

it("長いものから並べる", () => {
  const twice = (text: string) => `${text}\nclass X {}\n${text}`;
  const code = { "a.ts": twice(block("a")), "b.ts": twice(`${block("b")}\nif (x) { y = [z]; }`) };
  const sizes = run(code)
    .slice(0, -1)
    .map((line) => Number.parseInt(line));
  expect(sizes).toHaveLength(2);
  expect(sizes[0]).toBeGreaterThan(sizes[1]);
});

it("同じ形が前に2つあれば、長く続くほうと組にする", () => {
  const longer = (name: string) => `${block(name)}\nif (x) { y = [z]; }`;
  const second = LINES + 2;
  const third = second + LINES + 2;
  expect(
    run({ "a.ts": `${block("a")}\nclass X {}\n${longer("b")}\nthrow x;\n${longer("c")}` })[0],
  ).toMatch(new RegExp(`a\\.ts:${second}-${second + LINES} and a\\.ts:${third}-${third + LINES}$`));
});

it("--across なら、2つのファイルにまたがるものだけを出す", () => {
  const both = `${block("one")}\nclass X {}\n${block("two")}`;
  expect(run({ "a.ts": both, "b.ts": block("three") }, ["--across"])).toEqual([
    expect.stringMatching(new RegExp(`tokens: a\\.ts:1-${LINES} and b\\.ts:1-${LINES}$`)),
    `1 repeats of ${MIN_TOKENS} tokens or more in 2 files`,
  ]);
});

it("コードを読めなければ、理由を出して 1 で終わる", () => {
  expect(main([], fakeShell([]))).toBe(1);
  expect(console.error).toHaveBeenCalledWith("git lists no JavaScript, TypeScript or Svelte here");
});

it.each([[["a.ts"]], [["--within"]]])("引数が %j なら、使い方を出す", (args) => {
  expect(main(args, fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});

it("読めないファイルは、挙げて除き、残りを見る", () => {
  run({ "a.ts": "", "broken.ts": "const = ;" });
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Left out: broken.ts"));
});
