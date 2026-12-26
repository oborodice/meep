import { expect, it } from "vitest";
import { lostLetters } from "./lost-letters.ts";

it.each([
  ["全部残っていれば0", "カード", "カードr1xx", 0],
  ["途中まで残っていれば、残りの数", "カード", "カードr1", 2],
  ["何も残っていなければ、打った数", "カード", "カード", 4],
  ["打つ前が空で、全部残っていれば0", "", "r1xx", 0],
  ["打つ前に空にした欄に、前の名前が戻っていれば、打った数", "", "r0xx", 4],
])("%s", (_, before, after, lost) => {
  expect(lostLetters(before, "r1xx", after)).toBe(lost);
});
