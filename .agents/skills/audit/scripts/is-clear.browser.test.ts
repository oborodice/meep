import { afterAll, beforeAll, expect, it } from "vitest";
import { addIsClear } from "./is-clear.ts";
import { openSmallPage } from "./test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
  await page.tab.evaluate(addIsClear);
});
afterAll(() => page?.close());

it.each([
  ["transparent", true],
  ["rgb(0 0 0 / 0)", true],
  ["oklch(0 0 0 / 0)", true],
  ["rgb(0 0 0 / 0.1)", false],
  ["oklch(0.5 0 0 / 0.1)", false],
  ["rgb(255 0 0)", false],
])("%s が完全に透明かは、%s", async (color, clear) => {
  await page.show(`<p style="color: ${color}"></p>`);
  const found = () => window.isClear(getComputedStyle(document.querySelector("p")!).color);
  expect(await page.tab.evaluate(found)).toBe(clear);
});
