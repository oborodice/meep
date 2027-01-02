import { expect, it, onTestFinished } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ViewerPicture from "./ViewerPicture.svelte";
import type { Point } from "../../../test/point";

// 今見ている画像か(current)で読み上げが変わることは、使う側(ViewerImage・ViewerBlobImage)のテストで確かめている

const RED = [255, 0, 0];
const LIME = [0, 255, 0];
const BLUE = [0, 0, 255];
const SIZE = 200;

// 前の半分(横長なら左、縦長なら上)が赤、後ろの半分が緑の絵
async function picture({ width, height }: { width: number; height: number }): Promise<string> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "lime";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "red";
  if (width > height) context.fillRect(0, 0, width / 2, height);
  else context.fillRect(0, 0, width, height / 2);
  const url = URL.createObjectURL(await canvas.convertToBlob());
  onTestFinished(() => URL.revokeObjectURL(url));
  return url;
}

// 要素を写し、その中の位置(px)の色を読めるようにする
async function colorsOf(element: HTMLElement): Promise<(at: Point) => number[]> {
  const shot = new Image();
  shot.src = `data:image/png;base64,${await page.screenshot({ element, base64: true, save: false })}`;
  await shot.decode();
  const context = new OffscreenCanvas(shot.width, shot.height).getContext("2d")!;
  context.drawImage(shot, 0, 0);
  const scale = shot.width / SIZE;
  return ({ x, y }) =>
    Array.from(context.getImageData(x * scale, y * scale, 1, 1).data).slice(0, 3);
}

// 絵より大きい、青い正方形の枠に入れる。絵は引き伸ばされて長い方の端まで届き、短い方の両側に 50px ずつ青い余白ができる
it.each([
  {
    shape: "横長",
    size: { width: 100, height: 50 },
    red: { x: 5, y: 60 },
    lime: { x: 195, y: 140 },
    margins: [
      { x: 5, y: 40 },
      { x: 195, y: 160 },
    ],
  },
  {
    shape: "縦長",
    size: { width: 50, height: 100 },
    red: { x: 60, y: 5 },
    lime: { x: 140, y: 195 },
    margins: [
      { x: 40, y: 5 },
      { x: 160, y: 195 },
    ],
  },
])(
  "枠より小さい $shape の画像も、切らず、ゆがめずに、枠いっぱいに、真ん中に出す",
  async ({ size, red, lime, margins }) => {
    const { container } = await render(ViewerPicture, {
      url: await picture(size),
      label: "画像1",
      current: true,
    });
    container.style.cssText = `position: fixed; inset: 0 auto auto 0; width: ${SIZE}px; height: ${SIZE}px; background: blue`;
    await (page.getByRole("img", { name: "画像1" }).element() as HTMLImageElement).decode();
    const colorAt = await colorsOf(container);
    expect(colorAt(red)).toEqual(RED);
    expect(colorAt(lime)).toEqual(LIME);
    expect(margins.map(colorAt)).toEqual([BLUE, BLUE]);
  },
);

it("マウスで払うときに、画像そのものを運ぶ動きにならないようにする", async () => {
  await render(ViewerPicture, {
    url: await picture({ width: 100, height: 50 }),
    label: "画像1",
    current: true,
  });
  await expect
    .element(page.getByRole("img", { name: "画像1" }))
    .toHaveAttribute("draggable", "false");
});
