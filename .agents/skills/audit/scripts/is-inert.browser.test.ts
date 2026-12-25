import { afterAll, beforeAll, expect, it } from "vitest";
import { addIsInert } from "./is-inert.ts";
import { openSmallPage } from "./test/small-page.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  small = await openSmallPage();
  await small.tab.evaluate(addIsInert);
});
afterAll(() => small?.close());

// main の中のボタンの文字と、答え
const ask = () =>
  small.tab.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("main button")].map((button) => [
        button.textContent,
        window.isInert(button),
      ]),
    ),
  );

it("操作できなくした囲みの中を言い当てる", async () => {
  await small.show("<button>外</button><div inert><button>中</button></div>");
  expect(await ask()).toEqual({ 外: false, 中: true });
});

it("モーダルのダイアログが開いている間、その後ろを言い当てる", async () => {
  await small.show("<button>後ろ</button><dialog><button>前</button></dialog>");
  await small.tab.evaluate(() => document.querySelector("dialog")!.showModal());
  expect(await ask()).toEqual({ 後ろ: true, 前: false });
});
