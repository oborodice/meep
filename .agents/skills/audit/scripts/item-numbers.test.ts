import { expect, it } from "vitest";
import { numbersOf } from "./item-numbers.ts";

it.each([
  ["1つ", "- **6.1.10**: a", ["6.1.10"]],
  ["いくつか", "- **6.1.1, B12**: a", ["6.1.1", "B12"]],
  ["太字でないもの", "- M1: a", ["M1"]],
  ["注の付いたもの", "- **M1** (Top 10): a", ["M1"]],
  ["行の途中だけにあるもの", "- See M1.", []],
  ["箇条書きでない行", "**M1**: a", []],
])("行の初めに並ぶ番号を返す: %s", (_, line, numbers) => {
  expect(numbersOf(line)).toEqual(numbers);
});
