import { afterEach, beforeEach, expect, it } from "vitest";
import { attach, drawImage } from "../../../audit/scripts/app/files.ts";
import { openSmallPage } from "../../../audit/scripts/test/small-page.ts";
import { growthBetween, takeHeap } from "./heap-growth.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeEach(async () => {
  page = await openSmallPage();
});
afterEach(() => page.close());

it("画面から外した後も変数が持つ要素の数と、その変数の名前を返し、捨てた要素は数えない", async () => {
  // Playwright が画面に足す道具は、初めに頼んだときに増える
  await page.show("");
  const before = await takeHeap(page.tab);
  await page.tab.evaluate(() => {
    const kept = Array.from({ length: 5 }, () => document.createElement("li"));
    Object.assign(window, { leftCards: kept });
    for (let i = 0; i < 1000; i++) document.createElement("s");
  });
  const growth = growthBetween(before, await takeHeap(page.tab));
  expect(growth).toContain("+5 <li> (0 → 5)");
  expect(growth).not.toContain("<s>");
  expect(growth).toMatch(/^- 5: .*leftCards: Array → <li>$/m);
});

it("attach が入れた欄は、開発者ツールが持つと返す", async () => {
  const image = await drawImage(page.tab, 20, 20);
  const before = await takeHeap(page.tab);
  await page.show('<form><p>画面</p><input type="file"></form>');
  await attach(page.tab.locator("form"), [image]);
  await page.show("");
  const growth = growthBetween(before, await takeHeap(page.tab));
  expect(growth).toMatch(/^- \d+: .*DevTools console: HTMLInputElement → .*<input type="file">/m);
});
