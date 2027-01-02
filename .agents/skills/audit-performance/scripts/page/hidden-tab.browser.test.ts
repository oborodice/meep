import { afterEach, beforeEach, expect, it } from "vitest";
import { newDevice, openTab } from "../../../audit/scripts/app/app.ts";
import { openSmallPage } from "../../../audit/scripts/test/small-page.ts";
import { setVisibility, watchActivity, type Activity } from "./hidden-tab.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
let during: (ms: number) => Promise<Activity>;
beforeEach(async () => {
  page = await openSmallPage(async (browser) => {
    const device = await newDevice(browser);
    during = await watchActivity(device);
    return device;
  });
});
afterEach(() => page.close());

it("隠れた・見えるようになったと、document にも window にも伝える", async () => {
  await page.tab.evaluate(() => {
    const told: unknown[] = [];
    Object.assign(window, { told });
    for (const target of [document, window])
      target.addEventListener("visibilitychange", () =>
        told.push([target === window, document.visibilityState, document.hidden]),
      );
  });
  await setVisibility(page.tab, "hidden");
  await setVisibility(page.tab, "visible");
  expect(await page.tab.evaluate(() => (window as unknown as { told: unknown }).told)).toEqual([
    [false, "hidden", true],
    [true, "hidden", true],
    [false, "visible", false],
    [true, "visible", false],
  ]);
});

it("待つ間に送ったものと動いたタイマーを返し、隠れて止めたものは返さない", async () => {
  await page.tab.evaluate(() => {
    setInterval(() => document.hidden || void fetch("/api/poll"), 100);
    let stays = 0;
    const timer = setInterval(() => stays++, 70);
    document.addEventListener("visibilitychange", () => clearInterval(timer));
  });
  const visible = await during(500);
  expect(Object.keys(visible.requests)).toEqual([`GET ${page.server.url}api/poll`]);
  expect(Object.keys(visible.timers).toSorted()).toEqual(["setInterval 100", "setInterval 70"]);
  await setVisibility(page.tab, "hidden");
  const hidden = await during(500);
  expect(hidden.requests).toEqual({});
  expect(Object.keys(hidden.timers)).toEqual(["setInterval 100"]);
});

it("端末のほかのタブの分も、種類ごとの回数で返し、待つ前に動いたものは入れない", async () => {
  await page.tab.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
  const other = await openTab(page.device, page.server.url);
  await other.evaluate(() => {
    const send = () => void fetch("/api/other", { method: "POST" });
    for (let i = 0; i < 2; i++) setTimeout(send, 200);
    setTimeout(() => setTimeout(() => {}), 200);
  });
  expect(await during(500)).toEqual({
    requests: { [`POST ${page.server.url}api/other`]: 2 },
    timers: { "setTimeout 200": 3, "setTimeout 0": 1 },
  });
});

it("覚える前に開いたタブがあれば、動かなかったとは答えずに投げる", async () => {
  const device = await newDevice(page.browser);
  const early = await openTab(device, page.server.url);
  const watched = await watchActivity(device);
  await expect(watched(0)).rejects.toThrow(`Call watchActivity before you open ${early.url()}`);
});

it("タイマーは、覚えている間も、渡した値で動き、取り消せて、文字のコードも動かす", async () => {
  const got = await page.tab.evaluate(async () => {
    const given: unknown[] = [];
    clearTimeout(setTimeout(() => given.push("取り消した"), 10));
    setTimeout((...values: unknown[]) => given.push(...values), 10, 1, "二");
    setTimeout("document.title = '文字から'", 10);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return [...given, document.title];
  });
  expect(got).toEqual([1, "二", "文字から"]);
});
