// 監査のエージェントが、動いているアプリを、本物のブラウザで使うための道具。使い方は ../../running-the-app.md。
// 手の動きは input.ts、ファイルを渡すのは files.ts、失敗は failures.ts が受け持つ。
// 端末は Playwright のブラウザの context 1つ、タブはその中の page 1つにする
// (context ごとに、Cookie・IndexedDB・ロック・Service Worker が分かれるため)。
// 使い始め・サインイン・アプリだけの操作は、プロジェクトの側が持つ。入れた先で、どちらも相手なしで動くように、
// 下の道具と同じ役目のものが、プロジェクトの側にもあることがある
import type {
  Browser as PlaywrightBrowser,
  BrowserContext,
  BrowserContextOptions,
  CDPSession,
  LaunchOptions,
  Page,
} from "playwright";
import { fromProject } from "../../../working-rules/scripts/project.ts";

// 画面の操作が進まないとき、あきらめるまで。決まりはなく、できた操作のうち一番遅かったもの
// (2.5秒。でたらめな操作を3回測った。2026-12-24)の4倍にした
const ACTION_TIMEOUT_MS = 10_000;
// 画面に出たかを、見に行く間隔。短く待てれば足りるため、選んだ値
const POLL_MS = 200;
// 画面の動き・色の移り変わりが終わるまで待つ時間。初めに測ったアプリの、一番長いもの(0.3秒)より長く選んだ。
// もっと長く動くアプリでは、途中を見てしまう
export const SETTLE_MS = 400;

export type Browser = PlaywrightBrowser;

// Playwright がなくても、使い方を出す等はできるように、ブラウザを始めるときに初めて、ないと言う
type Loaded = { playwright: typeof import("playwright") } | { error: unknown };
function load(): Loaded {
  try {
    return { playwright: fromProject("playwright") };
  } catch (error) {
    return { error };
  }
}
const loaded = load();

// 手元のデータを消したりビルドしたりするスクリプトは、その前にこれを呼ぶ。Playwright がなければ、わけを投げる
export function needPlaywright(): typeof import("playwright") {
  if ("error" in loaded) throw loaded.error;
  return loaded.playwright;
}

// args は、Chromium の起動の引数。options は、Playwright の launch のほかの設定
export async function startBrowser(
  args: string[] = [],
  options: Omit<LaunchOptions, "args"> = {},
): Promise<Browser> {
  return needPlaywright().chromium.launch({ ...options, args });
}

// 指で触る、画面の狭いスマホ。newDevice に渡す
export const PHONE: BrowserContextOptions =
  "playwright" in loaded ? loaded.playwright.devices["Pixel 7"]! : {};

// 何も保存していない、サインインもしていない端末
export async function newDevice(
  browser: Browser,
  options: BrowserContextOptions = {},
): Promise<BrowserContext> {
  const device = await browser.newContext(options);
  device.setDefaultTimeout(ACTION_TIMEOUT_MS);
  return device;
}

// 端末のタブを開く。わざと失敗を起こすときは、例外だけを出す
export async function openQuietTab(
  device: BrowserContext,
  url: string,
  name = "tab",
  prepare: (tab: Page) => void = () => {},
): Promise<Page> {
  const tab = await device.newPage();
  prepare(tab);
  tab.on("pageerror", (error) => console.log(`[${name}] exception:`, error));
  await tab.goto(url);
  return tab;
}

// コンソールの警告とエラーも、どのタブのものか分かるように名前を付けて出すタブ
export const openTab = (device: BrowserContext, url: string, name = "tab"): Promise<Page> =>
  openQuietTab(device, url, name, (tab) =>
    tab.on("console", (message) => {
      if (["warning", "error"].includes(message.type())) console.log(`[${name}] ${message.text()}`);
    }),
  );

// 開発者ツールとのつながりは、タブごとに1つを使い続ける(閉じると、オフラインの再現 context.setOffline まで解けるため)
const sessions = new WeakMap<Page, CDPSession>();
export async function devtoolsOf(tab: Page): Promise<CDPSession> {
  const session = sessions.get(tab) ?? (await tab.context().newCDPSession(tab));
  sessions.set(tab, session);
  return session;
}

// ready が真になるまで待つ。ならなければ、reason で投げる
export async function waitUntil(
  tab: Page,
  ready: () => Promise<boolean>,
  reason: string,
): Promise<void> {
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (!(await ready())) {
    if (Date.now() > deadline) throw new Error(reason);
    await tab.waitForTimeout(POLL_MS);
  }
}

// アプリが Service Worker を使うか。登録は、読み込みの少し後のことがあるため、画面が一段落してから呼ぶ
export const hasServiceWorker = (tab: Page): Promise<boolean> =>
  tab.evaluate(async () => (await navigator.serviceWorker?.getRegistration()) !== undefined);

// オフラインでも開けるように、Service Worker が動き出すのを待ってから読み直す(サインインのすぐ後は、まだ動いていないことがある)。
// 読み直した画面は、初めから Service Worker が受け持つ
export async function reloadWithServiceWorker(tab: Page): Promise<void> {
  const isActive = () =>
    tab.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated",
    );
  await waitUntil(tab, isActive, "No Service Worker started");
  await tab.reload();
}
