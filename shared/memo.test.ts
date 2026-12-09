import { describe, expect, it, vi } from "vitest";
import { MAX_BODY_LENGTH, isBlank, isEmptyMemo, isTooLong, lengthLabel } from "./memo";

describe("isBlank", () => {
  it("空白・改行だけなら空とみなす", () => {
    expect(isBlank("")).toBe(true);
    expect(isBlank(" \n\t　")).toBe(true);
  });

  it("文字が1つでもあれば空ではない", () => {
    expect(isBlank(" a ")).toBe(false);
  });
});

describe("isEmptyMemo", () => {
  it("本文が空(空白・改行だけ)で、画像もなければ空", () => {
    expect(isEmptyMemo(" \n", 0)).toBe(true);
  });

  it("本文が空でも、画像があれば空ではない(画像だけのメモ)", () => {
    expect(isEmptyMemo(" \n", 1)).toBe(false);
  });

  it("本文があれば、画像がなくても空ではない", () => {
    expect(isEmptyMemo("a", 0)).toBe(false);
  });
});

describe("isTooLong", () => {
  it("上限ちょうどまでは長すぎない", () => {
    expect(isTooLong("a".repeat(MAX_BODY_LENGTH))).toBe(false);
  });

  it("上限を1文字でも超えたら長すぎる", () => {
    expect(isTooLong("a".repeat(MAX_BODY_LENGTH + 1))).toBe(true);
  });

  it("文字数は JS の length で数える(絵文字は2文字)", () => {
    expect(isTooLong("😀".repeat(MAX_BODY_LENGTH / 2))).toBe(false);
    expect(isTooLong(`${"😀".repeat(MAX_BODY_LENGTH / 2)}a`)).toBe(true);
  });
});

describe("lengthLabel", () => {
  it("今の文字数と上限を、桁区切りを付けて出す", () => {
    expect(lengthLabel("a".repeat(123_456))).toBe("123,456 / 100,000文字");
  });

  it("文字数は isTooLong と同じく JS の length で数える(絵文字は2文字)", () => {
    expect(lengthLabel("😀".repeat(60_000))).toBe("120,000 / 100,000文字");
  });

  it("桁区切りは、端末の言語の設定によらず日本語の形にする", () => {
    // テストを動かす機械の言語の設定は変えられないため、桁区切りに日本語を渡しているかを見る
    const format = vi.spyOn(Number.prototype, "toLocaleString");
    lengthLabel("a");
    expect(format.mock.calls).toEqual([["ja-JP"], ["ja-JP"]]);
  });
});
