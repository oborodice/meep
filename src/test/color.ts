import { animationsDone } from "./wait";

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

// 画面に出る sRGB の値(rgb(…) の書き方)。oklch 等で書いた色と、#rrggbb で書いた色を比べるため
export function screenColor(css: string): string {
  return `rgb(${paint([css]).join(", ")})`;
}

// 要素の左寄り(中のアイコン・文字を避けた所)で見えている背景の色(下から順に塗り重ねる色の並び)。
// その点で要素の下に重なる要素の背景を集める(要素の親でない要素、例えば重ねて置いた行のリンクの背景も含めるため)
function backgroundLayers(element: Element): string[] {
  const box = element.getBoundingClientRect();
  const stack = document.elementsFromPoint(box.left + 3, box.top + box.height / 2);
  const index = stack.indexOf(element);
  if (index === -1) throw new Error("The element is not at its own left edge");
  return stack
    .slice(index)
    .reverse()
    .map((under) => getComputedStyle(under).backgroundColor);
}

// 線の色(app.css の border-line・border-line-strong)。部品のテストは、色の式でなくこれと比べる(式は app.css のテストだけが見る)。
// テーマの変数はその場で計算させる(@theme inline)ため CSS の変数としては読めず、線を引いた要素を置いて読む
function borderOf(tag: string, className: string): string {
  return measured(
    tag,
    (probe) => (probe.className = className),
    (style) => style.borderTopColor,
  );
}

export const lineColor = (): string => borderOf("div", "border border-line");
// 選んでいる所の線。入力欄のいつもの枠と同じ色(app.css)のため、入力欄を置いて読む(選ばせると、テストで選んでいる所が動くため)
const lineStrongColor = (): string => borderOf("input", "input");

// 選んでいる間の枠(app.css の selected-frame)が付いているか。部品のテストは付いているかだけを見る(見た目は app.css のテストで確かめる)
export function hasSelectedFrame(element: Element): boolean {
  const style = getComputedStyle(element);
  return style.borderTopColor === lineStrongColor() && style.boxShadow !== "none";
}

// CSS の色の書き方(var(--color-base-100)・color-mix(...) 等)を、getComputedStyle が返す書き方にする(比べるため)
export function cssColor(css: string): string {
  return measured(
    "div",
    (probe) => (probe.style.color = css),
    (style) => style.color,
  );
}

// 測るための要素を一時だけ置き、整えてから、計算された見た目を読む(読んだら外す)
function measured(
  tag: string,
  setUp: (probe: HTMLElement) => void,
  read: (style: CSSStyleDeclaration) => string,
): string {
  const probe = document.body.appendChild(document.createElement(tag));
  try {
    setUp(probe);
    return read(getComputedStyle(probe));
  } finally {
    probe.remove();
  }
}

// 文字の色(アイコンは currentColor で描く)が、テーマの赤(error)か
export async function isErrorColor(element: Element): Promise<boolean> {
  await animationsDone(element);
  return getComputedStyle(element).color === cssColor("var(--color-error)");
}

// 色の見分けにくい人の見え方を再現する行列(Machado ら、2009。一番強い場合)。
// Chromium の開発者ツールの再現と同じもので、光の強さに比例する値にかける
const VISION_DEFICIENCIES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
} as const;

type VisionDeficiency = keyof typeof VISION_DEFICIENCIES;
export const VISION_DEFICIENCY_NAMES = Object.keys(VISION_DEFICIENCIES) as VisionDeficiency[];

// WCAG の相対輝度。見分けにくい人の見え方は、光の強さに比例する値に行列をかけて再現する
function luminance(rgb: Rgb, deficiency?: VisionDeficiency): number {
  const value = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = deficiency
    ? VISION_DEFICIENCIES[deficiency].map((row) =>
        Math.min(1, Math.max(0, row[0] * value[0] + row[1] * value[1] + row[2] * value[2])),
      )
    : value;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// 背景(下から順に塗り重ねる色の並び)の上に文字色を重ねたときの、背景とのコントラスト比(1〜21)。
// 画像の上の文字のように、背景を画面から読めないときは、背景の色を決めて(白い画像等)測る。
// deficiency を渡すと、色の見分けにくい人の見え方で測る
export function contrastOver(
  color: string,
  background: string[],
  deficiency?: VisionDeficiency,
): number {
  const [lighter, darker] = [paint([...background, color]), paint(background)]
    .map((rgb) => luminance(rgb, deficiency))
    .sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

// 要素の枠の線と、要素を置いた面(要素の下に見えている背景)のコントラスト比(1〜21)。
// 押せる所の境目が見えるか(比3以上)を測る
export async function borderContrast(element: Element): Promise<number> {
  await animationsDone(element);
  return contrastOver(
    getComputedStyle(element).borderTopColor,
    backgroundLayers(element).slice(0, -1),
  );
}

// 要素の文字色(アイコンは currentColor で描く)と、見えている背景のコントラスト比(1〜21)。
// 文字色が薄い色(text-base-content/70 等)のときは、背景の上に重ねた色で比べる(白い紙の上に重ねると、暗いテーマで高く出る)。
// 文字でない印(行の縦の線等)は、その色を渡す
export async function contrastWithBackground(element: Element, color?: string): Promise<number> {
  await animationsDone(element);
  return contrastOver(color ?? getComputedStyle(element).color, backgroundLayers(element));
}
