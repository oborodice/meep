import { afterEach, expect, it } from "vitest";
import { isOnPicture } from "./picture-hit";

let img: HTMLImageElement | undefined;

afterEach(() => {
  img?.remove();
  img = undefined;
});

// 横長(200×100)の絵を、400×400 の枠に object-contain で置く。絵は 400×200 で、上下に 100 ずつ余白ができる
async function show(width = 200, height = 100): Promise<DOMRect> {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")!.fillRect(0, 0, width, height);
  img = document.body.appendChild(document.createElement("img"));
  img.style.cssText = "position: fixed; left: 0; top: 0; width: 400px; height: 400px";
  img.className = "object-contain";
  img.src = URL.createObjectURL(await canvas.convertToBlob());
  await img.decode();
  return img.getBoundingClientRect();
}

it("絵が描かれている所(真ん中)と、その端は、絵の上とする", async () => {
  const box = await show();
  expect(isOnPicture(img!, box.left + 200, box.top + 200)).toBe(true);
  expect(isOnPicture(img!, box.left + 1, box.top + 101)).toBe(true);
  expect(isOnPicture(img!, box.left + 399, box.top + 299)).toBe(true);
});

it("絵の上下の余白(要素の中だが、絵はない所)は、絵の上としない", async () => {
  const box = await show();
  expect(isOnPicture(img!, box.left + 200, box.top + 50)).toBe(false);
  expect(isOnPicture(img!, box.left + 200, box.top + 350)).toBe(false);
});

it("縦長の絵なら、左右の余白を、絵の上としない", async () => {
  const box = await show(100, 200);
  expect(isOnPicture(img!, box.left + 50, box.top + 200)).toBe(false);
  expect(isOnPicture(img!, box.left + 200, box.top + 200)).toBe(true);
});

it("読み終えていない(絵の大きさが分からない)なら、どこも絵の上としない", () => {
  img = document.body.appendChild(document.createElement("img"));
  img.style.cssText = "position: fixed; left: 0; top: 0; width: 400px; height: 400px";
  expect(isOnPicture(img, 200, 200)).toBe(false);
});
