import { page } from "vitest/browser";

// テストの画面の大きさ(幅・高さ。px)
type Size = { width: number; height: number };

// Vitest のブラウザのテストの既定の大きさ(設定では変えていない)。テストはふだんこの大きさで動く
export const DEFAULT_SIZE: Size = { width: 414, height: 896 };
// 狭い画面(スマホ。サイドバーを引き出して使う、768px 未満)と、広い画面(PC)
export const NARROW: Size = { width: 400, height: 800 };
export const WIDE: Size = { width: 1200, height: 800 };
// 狭い画面と広い画面の境目の、すぐ手前と、ちょうど
export const WIDEST_NARROW: Size = { width: 767, height: 800 };
export const NARROWEST_WIDE: Size = { width: 768, height: 800 };

let changed = false;

// 画面の大きさを変える。テストの終わりに、既定の大きさに戻す(browser-setup.ts の resetViewport)
export async function setViewport(size: Size): Promise<void> {
  changed = true;
  await page.viewport(size.width, size.height);
}

// 変えていたら、既定の大きさに戻す(測るテストが、前のテストで変えた大きさで動かないように)
export async function resetViewport(): Promise<void> {
  if (!changed) return;
  changed = false;
  await page.viewport(DEFAULT_SIZE.width, DEFAULT_SIZE.height);
}
