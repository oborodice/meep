import { expect, it } from "vitest";
import { memo, memoImage } from "#shared/test/memo";
import { LONG_MEMO_NAME_LENGTH, MEMO_NAME_LENGTH, memoName } from "./memo-name";

const nameOf = (body: string) => memoName(memo("a", body));

it("最初の行を「」で囲む", () => {
  expect(nameOf("買い物\n牛乳\n卵")).toBe("「買い物」");
});

it("前後の空白を除き、空の行・空白だけの行は飛ばす", () => {
  expect(nameOf("\n  \n  買い物  \n牛乳")).toBe("「買い物」");
});

it("長い行は、決まった文字数で切って「…」を付ける。ちょうどなら切らない", () => {
  const exact = "あ".repeat(MEMO_NAME_LENGTH);
  expect(nameOf(exact)).toBe(`「${exact}」`);
  expect(nameOf(`${exact}い`)).toBe(`「${exact}…」`);
});

it.each([
  ["2つの符号で1文字の絵文字", "😀"],
  ["国旗", "🇯🇵"],
  ["いくつもの絵文字をつないだ家族", "👨‍👩‍👧"],
])("%sも1文字と数え、途中で切らない", (_, emoji) => {
  const exact = emoji.repeat(MEMO_NAME_LENGTH);
  expect(nameOf(exact)).toBe(`「${exact}」`);
  expect(nameOf(`${exact}${emoji}`)).toBe(`「${exact}…」`);
});

it("長さを渡したら、その文字数で切る", () => {
  const exact = "あ".repeat(LONG_MEMO_NAME_LENGTH);
  expect(memoName(memo("a", exact), LONG_MEMO_NAME_LENGTH)).toBe(`「${exact}」`);
  expect(memoName(memo("a", `${exact}い`), LONG_MEMO_NAME_LENGTH)).toBe(`「${exact}…」`);
});

it("本文が空(空白・改行だけ)なら、空のメモと呼ぶ", () => {
  expect(nameOf("")).toBe("空のメモ");
  expect(nameOf(" \n \n")).toBe("空のメモ");
});

it("本文が空でも、画像があれば、画像だけのメモと呼ぶ(空のメモではないため)", () => {
  expect(memoName(memo("a", " \n", { images: [memoImage("i1")] }))).toBe("画像だけのメモ");
});

it("本文も画像もあれば、本文で呼ぶ", () => {
  expect(memoName(memo("a", "買い物", { images: [memoImage("i1")] }))).toBe("「買い物」");
});
