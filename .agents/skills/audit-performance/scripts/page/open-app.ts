// 中身を entries 件持つサーバと、それを使う遅い端末を用意する。画面を測るスクリプトが使う
import type { Page } from "playwright";
import { newDevice, startBrowser } from "../../../audit/scripts/app/app.ts";
import type { App } from "../app-file.ts";
import { observe, untilQuiet } from "./page-cost.ts";
import { slowDownToPhone } from "./phone-speed.ts";

// 遅くした画面で、多くの中身を受け取り終えるまで待てる長さと、スクリプトごとあきらめるまで
const TIMEOUT_MS = 2 * 60_000;
const MINUTES = 15;

export const scrollTo = (tab: Page, end: "top" | "bottom") =>
  tab.evaluate((end) => window.scrollTo(0, end === "top" ? 0 : document.body.scrollHeight), end);

export type Opened<D = unknown> = {
  url: string;
  // アプリの fill が返したもの
  data: D;
  // 何も保存していない、新しい端末のタブ。まだ何も開いていない。
  // slow を false にすると、CPU を遅くしない
  newTab: (options?: { slow?: boolean }) => Promise<Page>;
  // 開いてサインインし、もう全ての中身を受け取った端末にする。中身の多い端末での最初の受け取りは長くかかりうるため、
  // それを測らないときに使う
  signInFilled: (tab: Page) => Promise<void>;
};

// use を終えたら(失敗しても)、ブラウザとサーバを止める
export async function withApp<D, T>(
  app: Pick<App<D>, "fill" | "start" | "device" | "prepareTab" | "openFilled">,
  port: number,
  entries: number,
  use: (opened: Opened<D>) => Promise<T>,
): Promise<T> {
  const data = await app.fill(entries);
  // ブラウザを始められなければ、サーバを残さない
  const browser = await startBrowser();
  const server = await app.start(port, MINUTES);
  async function newTab({ slow = true } = {}): Promise<Page> {
    const device = await newDevice(browser, app.device);
    device.setDefaultTimeout(TIMEOUT_MS);
    await observe(device);
    const tab = await device.newPage();
    await app.prepareTab?.(tab);
    if (slow) await slowDownToPhone(tab);
    return tab;
  }
  async function signInFilled(tab: Page): Promise<void> {
    await app.openFilled(tab, server.url, data);
    await untilQuiet(tab);
  }
  try {
    return await use({ url: server.url, data, newTab, signInFilled });
  } finally {
    await browser.close();
    await server.stop();
  }
}
