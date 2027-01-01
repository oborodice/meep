import { expect, it } from "vitest";
import { pick, randomFrom } from "./random.ts";

const numbers = (seed: number, count = 1000) => {
  const random = randomFrom(seed);
  return Array.from({ length: count }, () => random());
};

it("同じ種なら同じ順に、違う種なら違う順に、数を返す", () => {
  expect(numbers(1)).toEqual(numbers(1));
  expect(numbers(1)).not.toEqual(numbers(2));
});

it("0以上1未満の数を、偏らずに返す", () => {
  const all = numbers(1);
  expect(all.every((n) => n >= 0 && n < 1)).toBe(true);
  const tenths = Array.from({ length: 10 }, (_, i) => all.filter((n) => Math.floor(n * 10) === i));
  // 1000個を10に分けると、100個ずつが目安
  for (const { length } of tenths) expect(length).toBeGreaterThan(60);
});

it("一覧の初めから終わりまでのどれかを選ぶ", () => {
  const list = ["初め", "中", "終わり"];
  expect([0, 0.5, 0.999].map((n) => pick(list, () => n))).toEqual(list);
});
