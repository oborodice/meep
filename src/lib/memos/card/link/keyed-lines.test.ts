import { describe, expect, it } from "vitest";
import { keepKeys } from "./keyed-lines";

// before の行を after に変えた後の、行ごとの、引き継いだ key の行(before の何行目か。新しい key なら "新")
function kept(before: string[], after: string[]): (number | "新")[] {
  const first = keepKeys([], before);
  const next = keepKeys(first, after);
  expect(next.map(({ text }) => text)).toEqual(after);
  expect(new Set(next.map(({ key }) => key)).size).toBe(after.length);
  return next.map(({ key }) => {
    const index = first.findIndex((line) => line.key === key);
    return index === -1 ? "新" : index;
  });
}

describe("行の key を引き継ぐ(keepKeys)", () => {
  it.each([
    ["変わらない", ["a", "b"], ["a", "b"], [0, 1]],
    ["1行の中の文字が変わる", ["a", "b", "c"], ["a", "bx", "c"], [0, 1, 2]],
    ["途中の行を改行で分ける", ["a", "bc", "d"], ["a", "b", "c", "d"], [0, 1, "新", 2]],
    ["初めに行を足す", ["a", "b"], ["x", "a", "b"], ["新", 0, 1]],
    ["終わりに行を足す", ["a", "b"], ["a", "b", "x"], [0, 1, "新"]],
    ["途中の行を消す", ["a", "b", "c"], ["a", "c"], [0, 2]],
    ["2行をつなげる", ["a", "b", "c", "d"], ["a", "bc", "d"], [0, 1, 3]],
    ["同じ文字の行の間に、同じ行を足す", ["a", "a"], ["a", "a", "a"], [0, 1, "新"]],
    ["同じ文字の行を減らす", ["a", "a", "a"], ["a", "a"], [0, 1]],
    ["全て消す", ["a", "b"], [], []],
    ["何もない所に足す", [], ["a"], ["新"]],
  ] as const)("%s", (_, before, after, expected) => {
    expect(kept([...before], [...after])).toEqual(expected);
  });
});
