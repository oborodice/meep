import { expect, it } from "vitest";
import { commentsOf, tokensOf } from "./tokens.ts";

const texts = (source: string) => tokensOf(source).map(({ text }) => text);

it("語・記号・文字列に分け、元の場所を付ける", () => {
  expect(tokensOf("a1 = 'b c'")).toEqual([
    { text: "a1", start: 0, end: 2, isComment: false },
    { text: "=", start: 3, end: 4, isComment: false },
    { text: "'b c'", start: 5, end: 10, isComment: false },
  ]);
});

it.each([
  ["行の終わりまで", "a // b 'c\nd", ["a", "d"], ["// b 'c"]],
  ["何行にもわたる", "a /* b\nc */ d", ["a", "d"], ["/* b\nc */"]],
  [
    "マークアップの",
    "<p> <!-- a\nb --> </p>",
    ["<", "p", ">", "<", "/", "p", ">"],
    ["<!-- a\nb -->"],
  ],
])("%sコメントを、語と分ける", (_, source, words, comments) => {
  expect(texts(source)).toEqual(words);
  expect(commentsOf(source).map(({ text }) => text)).toEqual(comments);
});

it("文字列の中の、コメントに見えるものと、逃がした引用符は、文字列のうち", () => {
  const strings = ['"https://a"', String.raw`'it\'s // x'`, "`/* ${b}\n*/`"];
  expect(texts(strings.join(" "))).toEqual(strings);
});
