import { afterAll, beforeAll, expect, it } from "vitest";
import { addContrastRatio } from "./contrast-ratio.ts";
import { openSmallPage } from "./test/small-page.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  small = await openSmallPage();
  await small.tab.evaluate(addContrastRatio);
});
afterAll(() => small?.close());

// 答えは、WCAG 2.2 の relative luminance の式で出したもの
it.each([
  ["白と黒", [255, 255, 255], [0, 0, 0], 21],
  ["順が逆でも同じ", [0, 0, 0], [255, 255, 255], 21],
  ["同じ色", [9, 9, 9], [9, 9, 9], 1],
  ["黒に近い色", [1, 1, 1], [0, 0, 0], 1.006],
  ["赤と白", [255, 0, 0], [255, 255, 255], 4.0],
  ["緑と白", [0, 255, 0], [255, 255, 255], 1.37],
  ["灰色と白", [118, 118, 118], [255, 255, 255], 4.54],
])("コントラスト比を答える: %s", async (_, a, b, expected) => {
  const ratio = await small.tab.evaluate(
    ([a, b]) => window.contrastRatio(new Uint8ClampedArray(a), new Uint8ClampedArray(b)),
    [a, b],
  );
  expect(ratio).toBeCloseTo(expected, 2);
});
