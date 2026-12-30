import { afterAll, beforeAll, expect, it } from "vitest";
import type { Page } from "playwright";
import { contrastBetween, lookChange } from "./compare-pictures.ts";
import { button, openBarePage } from "./test/bare-page.ts";

let small: Awaited<ReturnType<typeof openBarePage>>;
let tab: Page;
beforeAll(async () => {
  small = await openBarePage();
  tab = small.tab;
});
afterAll(() => small?.close());
const show = (html: string) => small.show(html);

it("見た目の変わり方を、変わった画素の割合と、一番変わった所の比で返す", async () => {
  await show(
    `<div style="padding: 6px">${button("", 88, 88, "background: white")}</div><style>button:hover { box-shadow: inset 0 0 0 100px black }</style>`,
  );
  const target = tab.getByRole("button");
  await tab.mouse.move(500, 500);
  // 周りの6pxも撮るため、100 × 100 のうちの 88 × 88
  expect(await lookChange(target, () => target.hover())).toBe(
    "77% of the pixels changed, by up to 21.00:1",
  );
  expect(await lookChange(target, async () => {})).toBe("nothing changed");
});

it("画面の外にあるものは、見える所まで送ってから比べる", async () => {
  await show(`<div style="height: 3000px"></div>${button("", 88, 88, "background: white")}`);
  const target = tab.getByRole("button");
  const blacken = () => target.evaluate((element) => (element.style.background = "black"));
  expect(await lookChange(target, blacken)).toContain("by up to 21.00:1");
});

it("前の移り変わりが終わってから act を行い、その移り変わりも終わってから比べる", async () => {
  await show(button("", 88, 88, "background: white; transition: background 0.3s"));
  const target = tab.getByRole("button");
  const paint = (color: string) =>
    target.evaluate((element, color) => (element.style.background = color), color);
  await tab.screenshot(); // 一度も描いていないと、移り変わらない
  await paint("black");
  expect(await lookChange(target, async () => {})).toBe("nothing changed");
  expect(await lookChange(target, () => paint("white"))).toContain("by up to 21.00:1");
});

it("今の画面の2つの点の色の、コントラスト比を返す", async () => {
  await show(`<div style="display: flex; height: 60px; background: black">
    ${button("", 20, 20)}${button("", 20, 20, "background: white")}</div>`);
  expect(await contrastBetween(tab, [30, 10], [50, 30])).toBeCloseTo(21);
  expect(await contrastBetween(tab, [50, 30], [30, 10])).toBeCloseTo(21);
  expect(await contrastBetween(tab, [25, 5], [35, 15])).toBe(1);
});
