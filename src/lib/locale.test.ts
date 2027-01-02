import { describe, expect, it, vi } from "vitest";
import { formatNumber } from "./locale";

describe("formatNumber", () => {
  it.each([
    [999, "999"],
    [1000, "1,000"],
    [1_234_567, "1,234,567"],
  ])("1,000から、3桁ごとに区切る(%i)", (value, text) => {
    expect(formatNumber(value)).toBe(text);
  });

  it("端末の言語の設定によらず、日本語の形にする", () => {
    // テストを動かす機械の言語の設定は変えられないため、日本語を渡しているかを見る
    const format = vi.spyOn(Number.prototype, "toLocaleString");
    formatNumber(1);
    expect(format).toHaveBeenCalledExactlyOnceWith("ja-JP");
  });
});
