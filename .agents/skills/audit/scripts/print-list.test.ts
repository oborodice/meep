import { expect, it } from "vitest";
import { firstFew } from "./print-list.ts";

it.each([
  [["a"], "a"],
  [["a", "b"], "a, b"],
  [["a", "b", "c", "d"], "a, b and 2 more"],
])("firstFew は、%j の初めの2つを並べ、残りがあれば、その数を添える", (items, expected) => {
  expect(firstFew(items, 2)).toBe(expected);
});
