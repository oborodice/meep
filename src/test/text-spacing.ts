// 文字の間を広げる利用者のスタイル(WCAG 1.4.12 の確かめに使う、ブックマークレットと同じ値)を、ページの全ての要素に当てる。
// テストの後に外す
import { onTestFinished } from "vitest";

export function applyTextSpacing(): void {
  const style = document.createElement("style");
  style.textContent = `* {
    line-height: 1.5 !important;
    letter-spacing: 0.12em !important;
    word-spacing: 0.16em !important;
  }
  p { margin-bottom: 2em !important; }`;
  document.head.append(style);
  onTestFinished(() => style.remove());
}
