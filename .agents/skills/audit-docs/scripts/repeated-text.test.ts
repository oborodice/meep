import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main, MIN_WORDS } from "./repeated-text.ts";

// 出すのに足りる、一番短い並び
const WORDS = Array.from({ length: MIN_WORDS }, (_, i) => `word${i}`);
const RUN = WORDS.join(" ");

// a.md と b.md の中身を渡し、出した行を返す。最後は件数の行
function linesFor(a: string, b: string): string[] {
  const shell = fakeShell([], { "git ls-files *.md": "a.md\nb.md" });
  expect(main([], shell, (path) => (path === "a.md" ? a : b))).toBe(0);
  return vi.mocked(console.log).mock.calls.map(([line]) => String(line));
}
const repeatsIn = (a: string, b: string) => linesFor(a, b).slice(0, -1);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("2つの文書にある同じ並びを、両方の場所と一緒に出す", () => {
  expect(repeatsIn(`# A\n\nsome ${RUN} end`, `other ${RUN} words`)).toEqual([
    `a.md:3 = b.md:1: ${RUN}`,
  ]);
});

it("もっと長く続けば、続く所までを1つにまとめる", () => {
  expect(repeatsIn(`${RUN} eleven twelve`, `${RUN} eleven twelve`)).toEqual([
    `a.md:1 = b.md:1: ${RUN} eleven twelve`,
  ]);
});

it("1つの文書の中の繰り返しも出す", () => {
  expect(repeatsIn(`${RUN}\n\n${RUN}`, "")).toEqual([`a.md:1 = a.md:3: ${RUN}`]);
});

it("大文字と小文字・記号・行の分け方・リンクの行き先が違っても、同じとみなす", () => {
  const other = `Word0, **word1** [word2](x.md#y)\n${WORDS.slice(3).join("; ")}.`;
  expect(repeatsIn(RUN, other)).toEqual([`a.md:1 = b.md:1: ${RUN}`]);
});

it.each([
  ["1語だけ足りない一致", WORDS.slice(1).join(" ")],
  ["コードブロックの中の一致", `\`\`\`\n${RUN}\n\`\`\``],
])("%sは出さない", (_, text) => {
  expect(repeatsIn(RUN, text)).toEqual([]);
});

it("最後に、見つけた数を出す", () => {
  expect(linesFor(RUN, RUN).at(-1)).toBe(
    `1 runs of ${MIN_WORDS} or more words stand in two places.`,
  );
});

it("文書を読めなければ、理由を出して 1 で終わる", () => {
  expect(main([], fakeShell(["git ls-files *.md"]))).toBe(1);
  expect(console.error).toHaveBeenCalledWith("failed: git ls-files *.md");
});

it("文書を渡せば、それだけを読む", () => {
  const texts: Record<string, string> = { "a.md": RUN, "b.md": `${RUN}\n\n${RUN}`, "c.md": RUN };
  const shell = fakeShell([], { "git ls-files *.md": Object.keys(texts).join("\n") });
  expect(main(["a.md", "c.md"], shell, (path) => texts[path] ?? "")).toBe(0);
  expect(vi.mocked(console.log).mock.calls.flat()).toEqual([
    `a.md:1 = c.md:1: ${RUN}`,
    `1 runs of ${MIN_WORDS} or more words stand in two places.`,
  ]);
});

it("知らないフラグなら、使い方を出す", () => {
  const shell = fakeShell([]);
  expect(main(["--unknown"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
