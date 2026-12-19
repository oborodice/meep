import { describe, expect, it, vi } from "vitest";
import {
  MAX_BODY_LENGTH,
  categoryOf,
  inCategory,
  isEmptyMemo,
  isTooLong,
  lengthLabel,
  spokenLengthLabel,
} from "./memo";

// 今あるカテゴリ
const EXISTING: ReadonlySet<string> = new Set(["c1", "c2"]);

describe("categoryOf", () => {
  it("入っているカテゴリが今あれば、その ID", () => {
    expect(categoryOf({ categoryId: "c1" }, EXISTING)).toBe("c1");
  });

  it("未分類なら null", () => {
    expect(categoryOf({ categoryId: null }, EXISTING)).toBeNull();
  });

  it("入っているカテゴリが消えていれば、未分類(null)", () => {
    expect(categoryOf({ categoryId: "gone" }, EXISTING)).toBeNull();
  });
});

describe("inCategory", () => {
  const memos = [
    { id: "a", categoryId: "c1" },
    { id: "b", categoryId: "c2" },
    { id: "c", categoryId: null },
    { id: "d", categoryId: "c1" },
    { id: "e", categoryId: "gone" },
  ];
  const ids = (list: { id: string }[]) => list.map((memo) => memo.id);

  it("そのカテゴリに入っているメモだけを、並びを変えずに取り出す", () => {
    expect(ids(inCategory(memos, "c1", EXISTING))).toEqual(["a", "d"]);
  });

  it("未分類(null)なら、未分類のメモと、消えたカテゴリのメモ", () => {
    expect(ids(inCategory(memos, null, EXISTING))).toEqual(["c", "e"]);
  });

  it("消えたカテゴリの ID では、何も取り出さない", () => {
    expect(inCategory(memos, "gone", EXISTING)).toEqual([]);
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

describe("spokenLengthLabel", () => {
  it("今の文字数と上限を、「/」を使わずに、桁区切りを付けて出す", () => {
    expect(spokenLengthLabel("a".repeat(123_456))).toBe("123,456文字、上限100,000文字");
  });

  it("桁区切りは、端末の言語の設定によらず日本語の形にする", () => {
    const format = vi.spyOn(Number.prototype, "toLocaleString");
    spokenLengthLabel("a");
    expect(format.mock.calls).toEqual([["ja-JP"], ["ja-JP"]]);
  });
});
