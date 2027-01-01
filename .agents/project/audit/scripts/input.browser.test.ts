import { afterAll, beforeAll, expect, it } from "vitest";
import { typeAtEnd } from "./input.ts";
import { openSmallPage } from "./test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());

it("欄の終わりに、1文字ずつ、間をあけてキーで打ち、欄から離れない", async () => {
  await page.show("<textarea>牛乳</textarea>");
  await page.tab.evaluate(() => {
    const field = document.querySelector("textarea")!;
    const times: number[] = [];
    Object.assign(window, { times });
    field.addEventListener("keydown", () => times.push(performance.now()));
  });
  const field = page.tab.locator("textarea");
  await typeAtEnd(field, " ab");
  expect(await field.inputValue()).toBe("牛乳 ab");
  const times = await page.tab.evaluate(() => (window as unknown as { times: number[] }).times);
  expect(times).toHaveLength(3);
  // タイマーは、数ミリ秒早く鳴ることがある
  expect(times[2]! - times[0]!).toBeGreaterThan(180);
  expect(await page.tab.evaluate(() => document.activeElement?.localName)).toBe("textarea");
});
