import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import {
  hasServiceWorker,
  openQuietTab,
  openTab,
  reloadWithServiceWorker,
  startBrowser,
} from "./app.ts";
import { intercept } from "./failures.ts";
import { openSmallPage } from "../test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());

it.each([
  ["ふつうのタブは、コンソールのエラーも", openTab, ["[phone] わざと", "[phone] exception:"]],
  ["静かなタブは、画面の例外だけを", openQuietTab, ["[phone] exception:"]],
])("%s、読み込みの間のものから出す", async (_, open, expected) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const html = "<script>console.error('わざと'); setTimeout(() => { throw new Error() })</script>";
  const fulfill = { contentType: "text/html; charset=utf-8", body: html };
  onTestFinished(await intercept(page.device, "**/early", (route) => route.fulfill(fulfill)));
  const tab = await open(page.device, `${page.server.url}early`, "phone");
  onTestFinished(() => tab.close());
  await vi.waitFor(() => expect(log.mock.calls.map(([first]) => first)).toEqual(expected));
});

it("ブラウザには、Playwright の起動の設定も渡す", async () => {
  await expect(startBrowser([], { executablePath: "/no/browser" })).rejects.toThrow("/no/browser");
});

it("文字を大きくしたブラウザを、起動の引数で始められる", async () => {
  const browser = await startBrowser(["--blink-settings=defaultFontSize=32"]);
  onTestFinished(() => browser.close());
  const tab = await browser.newPage();
  expect(await tab.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
    "32px",
  );
});

it("Service Worker が登録されているかを答え、動き出すのを待ってから読み直すので、読み直した画面には付いている", async () => {
  onTestFinished(async () => {
    await page.tab.evaluate(async () =>
      (await navigator.serviceWorker.getRegistration())!.unregister(),
    );
    await page.tab.reload();
  });
  expect(await hasServiceWorker(page.tab)).toBe(false);
  await page.tab.evaluate(() => void navigator.serviceWorker.register("/sw.js"));
  await reloadWithServiceWorker(page.tab);
  expect(await hasServiceWorker(page.tab)).toBe(true);
  expect(await page.tab.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
});
