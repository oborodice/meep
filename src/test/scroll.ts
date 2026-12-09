// ブラウザのテストで、ページを縦にスクロールする・スクロールした先に要素を置く。
// スクロールは、テストの終わりに一番上へ戻す(次のテストに、スクロールした位置を持ち越さないように)
import { onTestFinished } from "vitest";

export function scrollPageTo(y: number): void {
  onTestFinished(() => window.scrollTo(0, 0));
  window.scrollTo(0, y);
}

// 一番下までスクロールする
export function scrollToBottom(): void {
  scrollPageTo(document.documentElement.scrollHeight);
}

// 画面の高さの screens 倍の余白を、ページの頭に置く。テストの終わりに外す。
// 後から描画した・足した要素は、余白の下(画面から screens 画面分下)になる
export function spaceAbove(screens: number): void {
  const spacer = document.createElement("div");
  spacer.style.height = `${window.innerHeight * screens}px`;
  document.body.prepend(spacer);
  onTestFinished(() => spacer.remove());
}
