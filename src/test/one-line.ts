// ブラウザのテストで、文字が1行に収まっているか(折り返していないか)を測る
export function isOneLine(element: Element): boolean {
  const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
  // 小数の丸めで、1行の高さが行の高さをわずかに超えることがあるため、1px まで許す
  return element.getBoundingClientRect().height <= lineHeight + 1;
}
