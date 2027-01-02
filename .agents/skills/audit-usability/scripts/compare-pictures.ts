// 監査のエージェントが、画面の絵を比べるための道具。状態による見た目の違いと、2つの点の色の差。
// よいかどうかは決めない。使い方は ../SKILL.md
import type { Locator, Page } from "playwright";
import { SETTLE_MS } from "../../audit/scripts/app/app.ts";
import { addContrastRatio } from "../../audit/scripts/contrast-ratio.ts";

declare global {
  interface Window {
    // 絵(base64 の PNG)の画素の色(comparePictures が用意する)
    pixelsOf: (png: string) => Promise<Uint8ClampedArray>;
  }
}

// 画面の中で動く(外の値は使えない)
function addPixelsOf(): void {
  window.pixelsOf = async (png) => {
    const response = await fetch(`data:image/png;base64,${png}`);
    const image = await createImageBitmap(await response.blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  };
}

type Clip = { x: number; y: number; width: number; height: number };
const shoot = async (tab: Page, clip: Clip) => (await tab.screenshot({ clip })).toString("base64");

// 2枚の絵を、compare で比べる。アプリの CSP は data: を読ませないため、何もないページの中で動かす
async function comparePictures<T>(
  tab: Page,
  pictures: [string, string],
  compare: (pictures: [string, string]) => Promise<T>,
): Promise<T> {
  const blank = await tab.context().newPage();
  try {
    await blank.evaluate(addContrastRatio);
    await blank.evaluate(addPixelsOf);
    return await blank.evaluate(compare, pictures);
  } finally {
    await blank.close();
  }
}

// 影や、選んだときの外側の線(太さと間が2px ずつ等)も入るように、要素の周りも撮る幅
const AROUND = 6;

// act の前と後で、target とその周りがどれだけ変わって見えるか。変わった画素の割合と、その前後のコントラスト比の真ん中と最大。
// 中の印が半分の px 動くだけでも、最大は大きく出るため、広い面の変わり方が分かるように、真ん中も返す
export async function lookChange(target: Locator, act: () => Promise<unknown>): Promise<string> {
  const tab = target.page();
  // 画面の外にあるものは撮れない
  await target.scrollIntoViewIfNeeded();
  await tab.waitForTimeout(SETTLE_MS);
  const box = await target.boundingBox();
  if (!box) throw new Error("Nothing to look at");
  const clip = {
    x: box.x - AROUND,
    y: box.y - AROUND,
    width: box.width + AROUND * 2,
    height: box.height + AROUND * 2,
  };
  const before = await shoot(tab, clip);
  await act();
  await tab.waitForTimeout(SETTLE_MS);
  return comparePictures(tab, [before, await shoot(tab, clip)], async (pictures) => {
    const [before, after] = await Promise.all(pictures.map(window.pixelsOf));
    const ratios: number[] = [];
    for (let i = 0; i < before.length; i += 4) {
      if ([0, 1, 2].every((k) => before[i + k] === after[i + k])) continue;
      ratios.push(window.contrastRatio(before.subarray(i, i + 4), after.subarray(i, i + 4)));
    }
    if (ratios.length === 0) return "nothing changed";
    ratios.sort((a, b) => a - b);
    const share = Math.round((ratios.length / (before.length / 4)) * 100);
    const middle = ratios[Math.floor(ratios.length / 2)];
    return `${share}% of the pixels changed, half of them by ${middle.toFixed(2)}:1 or more, the most by ${ratios.at(-1)!.toFixed(2)}:1`;
  });
}

type Point = [x: number, y: number];

// 今の画面の2つの点(左上からの px)の色の、コントラスト比
export async function contrastBetween(tab: Page, a: Point, b: Point): Promise<number> {
  const at = ([x, y]: Point) => shoot(tab, { x, y, width: 1, height: 1 });
  return comparePictures(tab, [await at(a), await at(b)], async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(window.pixelsOf));
    return window.contrastRatio(a.subarray(0, 4), b.subarray(0, 4));
  });
}
