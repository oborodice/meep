import { afterAll, beforeAll, expect, it } from "vitest";
import type { Page } from "playwright";
import { watchShifts } from "./shifts.ts";
import { button, openBarePage } from "./test/bare-page.ts";

let small: Awaited<ReturnType<typeof openBarePage>>;
let tab: Page;
beforeAll(async () => {
  small = await openBarePage();
  tab = small.tab;
});
afterAll(() => small?.close());
const show = (html: string) => small.show(html);

it("動いた物を、前と後の位置・押したすぐ後かと並べて、1度だけ返す", async () => {
  await show(`<i id="above" style="display: block"></i>${button("押す", 100, 50)}`);
  const shifts = await watchShifts(tab);
  const push = () =>
    tab.evaluate(() => (document.querySelector<HTMLElement>("#above")!.style.height = "40px"));
  await push();
  expect(await shifts()).toEqual(["<button> 押す: 0 0 100 50 -> 0 40 100 50, by itself"]);
  expect(await shifts()).toEqual([]);
  await tab.evaluate(() => {
    document.querySelector("button")!.onclick = () =>
      (document.querySelector<HTMLElement>("#above")!.style.height = "80px");
  });
  await tab.getByRole("button").click();
  expect(await shifts()).toEqual(["<button> 押す: 0 40 100 50 -> 0 80 100 50, just after input"]);
});

it("文字だけが動いたら、それを囲む要素の名前で返す", async () => {
  await show(`<p><i id="before" style="display: inline-block"></i>動く文字</p>`);
  const shifts = await watchShifts(tab);
  await tab.evaluate(() => (document.querySelector<HTMLElement>("#before")!.style.width = "80px"));
  expect(await shifts()).toEqual([expect.stringMatching(/^<p> 動く文字: /)]);
});
