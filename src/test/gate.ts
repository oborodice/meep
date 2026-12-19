import { onTestFinished } from "vitest";

// 開けるまで待たせる仕掛け。返した opened を、置き換えた処理(通信等)に待たせ、open で進める。
// 処理の最中(送っている最中・受け取りの最中等)を作るのに使う
// テストの終わりには必ず開ける(開ける前に落ちたとき、待たせた処理が残り、後のテストまで止めないように)。テストの中で作る
export function gate(): { opened: Promise<void>; open: () => void } {
  const { promise: opened, resolve: open } = Promise.withResolvers<void>();
  onTestFinished(() => open());
  return { opened, open };
}
