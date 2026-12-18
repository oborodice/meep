// 開けるまで待たせる仕掛け。返した opened を、置き換えた処理(通信等)に待たせ、open で進める。
// 処理の最中(送っている最中・受け取りの最中等)を作るのに使う
export function gate(): { opened: Promise<void>; open: () => void } {
  const { promise: opened, resolve: open } = Promise.withResolvers<void>();
  return { opened, open };
}
