import { afterAll, beforeAll, expect, it } from "vitest";
import { addIsClear } from "./is-clear.ts";
import { openSmallPage } from "./test/small-page.ts";
import { addTopAt } from "./top-at.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
  await page.tab.evaluate(addIsClear);
  await page.tab.evaluate(addTopAt);
});
afterAll(() => page?.close());

// id が target のものの真ん中で、一番上に見えている物の id
async function onTop(html: string): Promise<string | undefined> {
  await page.show(html);
  return page.tab.evaluate(() => {
    const target = document.querySelector("#target")!;
    const { left, top, width, height } = target.getBoundingClientRect();
    return window.withTopAt((topAt) => topAt(target, left + width / 2, top + height / 2))?.id;
  });
}

const under = (over: string, target = "") => `<div style="position: relative; width: 90px">
  <p id="target" style="height: 90px; margin: 0; ${target}">下</p>${over}</div>`;
const over = (style: string, inside = "") =>
  `<div id="over" style="position: absolute; inset: 0; ${style}">${inside}</div>`;
const THROUGH = "pointer-events: none";
const PICTURE = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

it.each([
  ["押しを受けるものなら、透明でも", over("")],
  ["押しを下へ通していても、背景に色があれば", over(`${THROUGH}; background: rgb(255 0 0 / 0.5)`)],
  [
    "押しを下へ通していても、背景に絵があれば",
    over(`${THROUGH}; background: linear-gradient(red, red)`),
  ],
])("上にあるものが%s、それを返す", async (_, html) => {
  expect(await onTop(under(html))).toBe("over");
});

it.each([
  ["絵", `<img id="picture" src="${PICTURE}" style="width: 90px; height: 90px">`],
  ["描いた絵", `<canvas id="picture" style="width: 90px; height: 90px"></canvas>`],
  ["図", `<svg width="90" height="90"><rect id="picture" width="90" height="90" /></svg>`],
])("押しを下へ通す囲みが透明でも、中の%sが重なっていれば、それを返す", async (_, inside) => {
  expect(await onTop(under(over(THROUGH, inside)))).toBe("picture");
});

it.each([
  ["透明なら", over(THROUGH)],
  ["文字だけなら", over(THROUGH, "<u>上の文字</u>".repeat(9))],
  ["見えないほど薄ければ", over(`${THROUGH}; opacity: 0; background: red`)],
])("押しを下へ通すものが%s、その下のものを返す", async (_, html) => {
  expect(await onTop(under(html))).toBe("target");
});

it("下のものが押しを通していても、上に何もなければ、それを返す", async () => {
  expect(await onTop(under("", THROUGH))).toBe("target");
});

it("画面の外では、何も返さない", async () => {
  expect(await onTop(`<p id="target" style="margin-top: 5000px">遠く</p>`)).toBeUndefined();
});

it("調べた後は、途中で失敗しても、押しの届く先を元に戻す", async () => {
  await page.show(under(over(`${THROUGH}; background: red`)));
  const hit = () => page.tab.evaluate(() => document.elementFromPoint(20, 20)?.id);
  await page.tab.evaluate(() => window.withTopAt(() => {}));
  expect(await hit()).toBe("target");
  await page.tab.evaluate(() => {
    try {
      window.withTopAt(() => {
        throw new Error("stopped");
      });
    } catch {}
  });
  expect(await hit()).toBe("target");
});
