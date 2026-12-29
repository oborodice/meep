declare global {
  interface Window {
    isClear: (color: string) => boolean;
  }
}

// 要素から読んだ色(getComputedStyle)が、完全に透明かを答える isClear を、画面に足す。
// 画面の中で動く(外の値は使えない)
export function addIsClear(): void {
  // Chromium は、書き方によって rgba(…, 0) か oklch(… / 0) の形で返す
  window.isClear = (color) => /^rgba\(.*, 0\)$|\/ 0\)$/.test(color);
}
