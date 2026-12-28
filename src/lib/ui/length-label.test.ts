import { describe, expect, it, vi } from "vitest";
import { lengthLabel, spokenLengthLabel } from "./length-label";

describe("lengthLabel", () => {
  it("今の文字数と上限を、桁区切りを付けて出す", () => {
    expect(lengthLabel("a".repeat(123_456), 100_000)).toBe("123,456 / 100,000文字");
  });

  it("文字数は isOverLimit と同じく JS の length で数える(絵文字は2文字)", () => {
    expect(lengthLabel("😀".repeat(60_000), 100_000)).toBe("120,000 / 100,000文字");
  });

  it("桁区切りは、端末の言語の設定によらず日本語の形にする", () => {
    // テストを動かす機械の言語の設定は変えられないため、桁区切りに日本語を渡しているかを見る
    const format = vi.spyOn(Number.prototype, "toLocaleString");
    lengthLabel("a", 1);
    expect(format.mock.calls).toEqual([["ja-JP"], ["ja-JP"]]);
  });
});

describe("spokenLengthLabel", () => {
  it("今の文字数と上限を、「/」を使わずに、桁区切りを付けて出す", () => {
    expect(spokenLengthLabel("a".repeat(123_456), 100_000)).toBe("123,456文字、上限100,000文字");
  });

  it("文字数は、画面に出すもの(lengthLabel)と同じ数え方にする(絵文字は2文字)", () => {
    expect(spokenLengthLabel("😀".repeat(60_000), 100_000)).toBe("120,000文字、上限100,000文字");
  });

  it("桁区切りは、端末の言語の設定によらず日本語の形にする", () => {
    const format = vi.spyOn(Number.prototype, "toLocaleString");
    spokenLengthLabel("a", 1);
    expect(format.mock.calls).toEqual([["ja-JP"], ["ja-JP"]]);
  });
});
