import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { inTime } from "#shared/time-limit";
import { openTab } from "../../../project/audit/scripts/app.ts";
import { openSmallPage } from "../../../project/audit/scripts/test/small-page.ts";
import {
  clearStorage,
  loseAnswers,
  loseRequests,
  setVisibility,
  suspend,
} from "./sync-failures.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());
beforeEach(() => void (page.server.received.length = 0));

it("裏に回った・表に戻ったと、window まで伝える", async () => {
  await page.tab.evaluate(() => {
    document.title = "";
    const note = () => (document.title += `${document.visibilityState} ${document.hidden}/`);
    addEventListener("visibilitychange", note);
  });
  await setVisibility(page.tab, "hidden");
  await setVisibility(page.tab, "visible");
  expect(await page.tab.title()).toBe("hidden true/visible false/");
});

const request = () => page.tab.evaluate(() => fetch("/memos").then(({ status }) => status));

it.each([
  ["送るものが失われると、サーバに届かない", loseRequests, 0],
  ["応答が失われると、サーバには届いている", loseAnswers, 1],
])("%s。画面にはどちらも失敗で、終えると元に戻る", async (_, lose, received) => {
  const restore = await lose(page.device, "**/memos");
  await expect(request()).rejects.toThrow("Failed to fetch");
  expect(page.server.received).toHaveLength(received);
  await restore();
  expect(await request()).toBe(200);
});

// CI で、ここのどこかが終わらないことがあった。テストの時間切れ(vitest.config.ts)は、どこで止まったかを言わないため、
// それより先に落とす。CPU が4つの PC で、8つのプロセスに CPU を使わせて測ると、全ての手順を合わせて、一番遅くて45ミリ秒だった(2027-01-02)
const STEP_LIMIT_MS = 10_000;

// 終わらなければ、name の所で止まったと言って落とす
const step = <T>(name: string, work: Promise<T>) =>
  inTime(work, STEP_LIMIT_MS, () => {
    throw new Error(`Stuck while ${name}`);
  });

it.each([
  ["1種類だけを頼めば、ほかは残る", "indexeddb", { cookies: 1, local: 1, databases: 0, caches: 1 }],
  ["全てを頼めば、何も残らない", "all", { cookies: 0, local: 0, databases: 0, caches: 0 }],
] as const)("端末のデータを消す。%s", async (_, kind, left) => {
  const { tab } = page;
  const setValues = () => {
    document.cookie = "a=1";
    localStorage.setItem("a", "1");
  };
  const openCache = async () => void (await caches.open("a"));
  const openDatabase = () =>
    new Promise<void>((resolve, reject) => {
      const opening = indexedDB.open("a");
      opening.addEventListener("success", () => resolve(opening.result.close()));
      opening.addEventListener("error", () => reject(opening.error));
      opening.addEventListener("blocked", () => reject(new Error("The database is still open")));
    });
  await step("setting the cookie and localStorage", tab.evaluate(setValues));
  await step("opening the cache", tab.evaluate(openCache));
  await step("opening the database", tab.evaluate(openDatabase));
  await step("clearing the storage", clearStorage(tab, kind));
  const values = () => ({ cookies: document.cookie ? 1 : 0, local: localStorage.length });
  const countDatabases = async () => (await indexedDB.databases()).length;
  const countCaches = async () => (await caches.keys()).length;
  expect({
    ...(await step("reading the cookie and localStorage", tab.evaluate(values))),
    databases: await step("listing the databases", tab.evaluate(countDatabases)),
    caches: await step("listing the caches", tab.evaluate(countCaches)),
  }).toEqual(left);
});

// 忙しい PC で、動いているタブが遅れるだけでは、届かない長さ
const STOPPED_MS = 500;

// 止めるタブと、そこへ知らせを送るタブ。止めるタブは、届いたものと、動かなかった一番長い間(ms)を覚える
async function openTwoTabs() {
  const [tab, other] = [
    await openTab(page.device, page.server.url),
    await openTab(page.device, page.server.url),
  ];
  onTestFinished(async () => {
    await tab.close();
    await other.close();
  });
  await tab.evaluate(() => {
    const state = { got: [] as string[], longestPause: 0 };
    Object.assign(window, { state });
    new BroadcastChannel("x").addEventListener("message", ({ data }) => state.got.push(data));
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      state.longestPause = Math.max(state.longestPause, now - last);
      last = now;
    }, 10);
  });
  const state = () =>
    tab.evaluate(
      () => (window as unknown as { state: { got: string[]; longestPause: number } }).state,
    );
  return { tab, other, state };
}

it("止めたタブは、動かすまで何もせず、その間に届いた知らせは、動いてから受け取る", async () => {
  const { tab, other, state } = await openTwoTabs();
  const resume = await suspend(tab);
  await other.evaluate(() => new BroadcastChannel("x").postMessage("止めている間"));
  await other.waitForTimeout(STOPPED_MS);
  resume();
  await vi.waitFor(async () => expect((await state()).got).toEqual(["止めている間"]));
  expect((await state()).longestPause).toBeGreaterThanOrEqual(STOPPED_MS);
});

it("同じプロセスで動くタブがほかにあれば、止めずに投げる", async () => {
  const { tab, state } = await openTwoTabs();
  // 開いた側と互いに触れるタブは、同じプロセスになる
  const opened = page.device.waitForEvent("page");
  await tab.evaluate(() => void window.open("/"));
  const popup = await opened;
  onTestFinished(() => popup.close());
  await expect(suspend(tab)).rejects.toThrow("Another tab runs in the same process");
  expect((await state()).got).toEqual([]);
});

it("タブを動かすプロセスが分からなければ、投げる", async () => {
  const session = await page.browser.newBrowserCDPSession();
  onTestFinished(() => session.detach().catch(() => {}));
  vi.spyOn(session, "send").mockResolvedValue({ processInfo: [] } as never);
  vi.spyOn(page.browser, "newBrowserCDPSession").mockResolvedValueOnce(session);
  await expect(suspend(page.tab)).rejects.toThrow("Can't tell which process runs the tab");
});

it("スクリプトが途中で終わるときは、止めたタブを動かす", async () => {
  const { tab, state } = await openTwoTabs();
  await suspend(tab);
  process.listeners("exit").at(-1)!(1);
  expect((await state()).got).toEqual([]);
});
