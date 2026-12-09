import { expect } from "vitest";

// 履歴の「戻る」は少し後に届くため、テストの終わりに戻り終えるのを待たないと、次のテストで足した印が戻されてしまう。
// テストの始めに今の履歴に目印を付け(markHistory)、終わりに、その目印まで戻り終えるのを待つ(返した関数)
let count = 0;

export function markHistory(): { state: unknown; settled: () => Promise<void> } {
  const state = { test: ++count };
  history.replaceState(state, "");
  return {
    state,
    settled: async () => {
      await expect.poll(() => history.state).toEqual(state);
    },
  };
}
