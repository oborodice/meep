// ブラウザのテストで、文字・アイコンの色が、その場所で見えている背景とどれだけ違うか(コントラスト比)を測る。
// 色は oklch 等で書かれ、薄い色を重ねることもあるため、canvas に塗らせて、画面に出る sRGB の値として読む
type Rgb = [number, number, number];

// 下から順に色を塗り重ね、できた色を読む(一番下は白い紙)
function paint(colors: string[]): Rgb {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas");
  for (const color of ["white", ...colors]) {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
  }
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

// 要素の左寄り(中のアイコン・文字を避けた所)で見えている背景。その点で要素の下に重なる要素の背景を、下から塗り重ねる
// (要素の親でない要素、例えば重ねて置いた行のリンクの背景も含めるため)
function backgroundOf(element: Element): Rgb {
  const box = element.getBoundingClientRect();
  const stack = document.elementsFromPoint(box.left + 3, box.top + box.height / 2);
  const index = stack.indexOf(element);
  if (index === -1) throw new Error("The element is not at its own left edge");
  return paint(
    stack
      .slice(index)
      .reverse()
      .map((under) => getComputedStyle(under).backgroundColor),
  );
}

// CSS の色の書き方(var(--color-base-100)・color-mix(...) 等)を、getComputedStyle が返す書き方にする(比べるため)
export function cssColor(css: string): string {
  const probe = document.body.appendChild(document.createElement("div"));
  try {
    probe.style.color = css;
    return getComputedStyle(probe).color;
  } finally {
    probe.remove();
  }
}

// WCAG の相対輝度
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// 要素の文字色(アイコンは currentColor で描く)と、見えている背景のコントラスト比(1〜21)。
// 色の移り変わり(transition)の途中で測らないよう、終わるまで待つ
export async function contrastWithBackground(element: Element): Promise<number> {
  await Promise.all(
    element.getAnimations({ subtree: true }).map((animation) => animation.finished),
  );
  const [lighter, darker] = [
    luminance(paint([getComputedStyle(element).color])),
    luminance(backgroundOf(element)),
  ].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}
