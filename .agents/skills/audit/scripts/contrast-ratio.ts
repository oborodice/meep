// 赤・緑・青(0〜255)と、不透明度
export type Pixel = Uint8ClampedArray;

declare global {
  interface Window {
    contrastRatio: (a: Pixel, b: Pixel) => number;
  }
}

// 2つの色の、WCAG のコントラスト比(1〜21)を答える contrastRatio を、画面に足す。
// 画面の中で動く(外の値は使えない)
export function addContrastRatio(): void {
  window.contrastRatio = (...pair) => {
    const [dark, light] = pair
      .map((pixel) => {
        const [r, g, b] = [...pixel].map((channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      })
      .sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
  };
}
