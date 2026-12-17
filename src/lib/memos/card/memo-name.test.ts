import { expect, it } from "vitest";
import { MEMO_NAME_LENGTH, memoName } from "./memo-name";

it("最初の行を「」で囲む", () => {
  expect(memoName("買い物\n牛乳\n卵")).toBe("「買い物」");
});

it("前後の空白を除き、空の行・空白だけの行は飛ばす", () => {
  expect(memoName("\n  \n  買い物  \n牛乳")).toBe("「買い物」");
});

it("長い行は、決まった文字数で切って「…」を付ける。ちょうどなら切らない", () => {
  const exact = "あ".repeat(MEMO_NAME_LENGTH);
  expect(memoName(exact)).toBe(`「${exact}」`);
  expect(memoName(`${exact}い`)).toBe(`「${exact}…」`);
});

it("絵文字(2つの符号で1文字)も1文字と数え、途中で切らない", () => {
  const emoji = "😀".repeat(MEMO_NAME_LENGTH + 1);
  expect(memoName(emoji)).toBe(`「${"😀".repeat(MEMO_NAME_LENGTH)}…」`);
});

it("本文が空(空白・改行だけ)なら、空のメモと呼ぶ", () => {
  expect(memoName("")).toBe("空のメモ");
  expect(memoName(" \n \n")).toBe("空のメモ");
});
