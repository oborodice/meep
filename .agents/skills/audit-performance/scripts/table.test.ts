import { expect, it } from "vitest";
import { fewToMany, median, spread, table } from "./table.ts";

it("列の幅をそろえ、2列目からは右に寄せる", () => {
  expect(
    table([
      ["request", "rows"],
      ["pull", "1"],
    ]),
  ).toBe("request  rows\npull        1");
});

it("少ないときと多いときの数を並べ、同じなら1つだけ出す", () => {
  expect(fewToMany(1, 20)).toBe("1 -> 20");
  expect(fewToMany(3, 3)).toBe("3");
});

it("真ん中の値は、数の大きさの順に並べて決める。偶数なら、真ん中の2つの平均", () => {
  expect(median([10, 9, 100])).toBe(10);
  expect(median([1, 2, 4, 100])).toBe(3);
});

it("時間は、真ん中の値と、一番短い・長いものを、ミリ秒の整数で出す", () => {
  expect(spread([30.2, 9.8, 20])).toBe("20 (10-30)");
});
