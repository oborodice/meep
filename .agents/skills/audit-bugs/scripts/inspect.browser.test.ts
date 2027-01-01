import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { countLeftovers } from "./inspect.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser?.close());

it("残っているものだけを数え、捨てたものは数えない", async () => {
  const tab = await browser.newPage();
  await tab.setContent("<main></main>");
  const before = await countLeftovers(tab);
  await tab.evaluate(() => {
    const add = () => {
      const button = document.createElement("button");
      button.addEventListener("click", () => {});
      return button;
    };
    for (let i = 0; i < 10; i++) add();
    document.querySelector("main")!.append(add(), add());
  });
  const { listeners, nodes } = await countLeftovers(tab);
  expect([listeners - before.listeners, nodes - before.nodes]).toEqual([2, 2]);
});
