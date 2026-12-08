// ブラウザのテストで、ページを縦にスクロールする。テストの終わりに一番上へ戻す(次のテストに、スクロールした位置を持ち越さないように)
import { onTestFinished } from "vitest";

export function scrollPageTo(y: number): void {
  onTestFinished(() => window.scrollTo(0, 0));
  window.scrollTo(0, y);
}

// 一番下までスクロールする
export function scrollToBottom(): void {
  scrollPageTo(document.documentElement.scrollHeight);
}
