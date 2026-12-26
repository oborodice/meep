import { expect, it } from "vitest";
import { nextChangeToken, placeOf } from "./change-token";

const NOW = Date.UTC(2026, 11, 26);

it("UUID の形にする", () => {
  // サーバ(z.uuid())が受け付ける形
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const first = nextChangeToken(undefined, NOW);
  expect(first).toMatch(uuid);
  expect(nextChangeToken(first, NOW + 1)).toMatch(uuid);
});

it.each([
  ["時計が進んだとき", NOW + 1],
  ["同じミリ秒", NOW],
  ["時計が戻ったとき", NOW - 100_000],
])("前の印より、文字の順で後になる(%s)", (_, now) => {
  const first = nextChangeToken(undefined, NOW);
  const second = nextChangeToken(first, now);
  const third = nextChangeToken(second, now);
  expect(second > first).toBe(true);
  expect(third > second).toBe(true);
});

it("桁が上がっても、文字の順で後になる", () => {
  const first = nextChangeToken(undefined, 0xffff);
  const second = nextChangeToken(first, 0);
  expect(second > first).toBe(true);
});

// 端末の保存場所を前の控えに戻すと、前の印も戻る
it("前の印が古くても、今の時刻より前の印にはしない", () => {
  const old = nextChangeToken(undefined, NOW);
  const sentLater = nextChangeToken(old, NOW + 1000);
  expect(nextChangeToken(old, NOW + 2000) > sentLater).toBe(true);
});

it("保存場所ごとの部分は、前の印から引き継ぎ、前の印がなければ新しくする", () => {
  const first = nextChangeToken(undefined, NOW);
  expect(placeOf(nextChangeToken(first, NOW + 1))).toBe(placeOf(first));
  expect(placeOf(nextChangeToken(undefined, NOW))).not.toBe(placeOf(first));
});
