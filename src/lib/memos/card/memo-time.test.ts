import { describe, expect, it } from "vitest";
import { formatMemoTime } from "./memo-time";

// 2026-12-17 05:05:00(世界協定時)
const TIME = Date.UTC(2026, 11, 17, 5, 5);

describe("formatMemoTime", () => {
  it("年月日と時刻を、画面の言葉(日本語)の並びで出す", () => {
    expect(formatMemoTime(TIME, "Asia/Tokyo")).toBe("2026/12/17 14:05");
  });

  it("同じ時点でも、タイムゾーンが違えば、その土地の日時で出す", () => {
    expect(formatMemoTime(TIME, "America/Los_Angeles")).toBe("2026/12/16 21:05");
  });

  it("古い日時も、今日の日時も、同じ形で出す(年を省かない)", () => {
    expect(formatMemoTime(Date.UTC(2025, 2, 4, 0, 30), "Asia/Tokyo")).toBe("2025/03/04 9:30");
    expect(formatMemoTime(Date.now(), "Asia/Tokyo")).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{1,2}:\d{2}$/);
  });
});
