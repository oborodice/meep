// 通信・保存・更新の失敗と、遅い端末を起こすための道具。返す関数を呼ぶと、元に戻る。使い方は ../../running-the-app.md
import type { BrowserContext, Page, Route } from "playwright";
import { devtoolsOf } from "./app.ts";

declare global {
  interface Window {
    // failWrites が差し替える前の、本物の書き込み
    realPut?: IDBObjectStore["put"];
  }
}

// device.route が受け取る、URL の型
export type UrlPattern = Parameters<BrowserContext["route"]>[0];

// 端末(どのタブも)の、url に合うリクエストを handle に渡す。返す関数を呼ぶと、元に戻す。
// 途中でタブが落ちる等して handle が失敗しても、スクリプトは止めず、理由だけを出す
export async function intercept(
  device: BrowserContext,
  url: UrlPattern,
  handle: (route: Route) => Promise<void>,
): Promise<() => Promise<void>> {
  const tryToHandle = (route: Route) =>
    handle(route).catch((error: Error) => {
      console.log(`[${route.request().url()}] not handled:`, error.message.split("\n")[0]);
    });
  await device.route(url, tryToHandle);
  return () => device.unroute(url, tryToHandle);
}

// url に合うリクエストに、サーバの代わりに status で答える(500 で失敗、401 でサインアウト、409 で古い版)。
// body は、画面が本文も見る応答のときに渡す
export const answerWith = (
  device: BrowserContext,
  url: UrlPattern,
  status: number,
  headers: Record<string, string> = {},
  body: object = {},
) =>
  intercept(device, url, (route) => route.fulfill({ status, headers, body: JSON.stringify(body) }));

type Held = { arrived: Promise<void>; release: () => Promise<void> };

// url に合うリクエストに before をした所で止め、release を呼ぶと、after に続ける。arrived は、最初のものが止まるまで待つ。
// 止めるのは、初めの most 個だけ。
// 途中でタブを閉じると、止めていたものを、ブラウザが自分でサーバに送ることがあり、サーバには2度届く。
// 閉じずに離れる(about:blank に移る・読み直す)なら、止めたままになる
async function hold<T>(
  device: BrowserContext,
  url: UrlPattern,
  before: (route: Route) => Promise<T>,
  after: (route: Route, result: T) => Promise<void>,
  most = Infinity,
): Promise<Held> {
  const { promise: released, resolve: letGo } = Promise.withResolvers<void>();
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
  const handling = new Set<Promise<void>>();
  let held = 0;
  const undo = await intercept(device, url, async (route) => {
    if (held++ >= most) return route.fallback();
    const handled = (async () => {
      const result = await before(route);
      arrive();
      await released;
      await after(route, result);
    })();
    // 失敗は、intercept が知らせる
    const over = handled.catch(() => {}).finally(() => handling.delete(over));
    handling.add(over);
    await handled;
  });
  return {
    arrived,
    release: async () => {
      letGo();
      // 渡し終える前に外すと、止めていたものも、サーバの答えを待っているものも、ブラウザがもう一度サーバに送る
      while (handling.size > 0) await Promise.all(handling);
      // 落ちたタブがあると終わらないことがあるため、待たない。端末を先に閉じていれば失敗するが、戻すものがない
      undo().catch(() => {});
    },
  };
}

// サーバが処理した後の応答を、release を呼ぶまで届けない(その間に、ほかの操作をはさむ)。arrived は、最初の応答が来るまで待つ。
// 画面は API_TIMEOUT_MS(画像は LARGE_TIMEOUT_MS。shared/api.ts)で待つのをやめる
export const holdAnswers = (device: BrowserContext, url: UrlPattern): Promise<Held> =>
  hold(
    device,
    url,
    (route) => route.fetch(),
    (route, response) => route.fulfill({ response }),
  );

// url に合う最初のリクエストだけを、release を呼ぶまでサーバに届けない。arrived は、それが送られるまで待つ。
// 後のもの(アプリが、あきらめた後に送り直すものも)は、追い越して届く。
// 画面が待つのをやめた(上と同じ時間)後や、タブがほかの画面に移った後に放しても届く
export const holdFirstRequest = (device: BrowserContext, url: UrlPattern): Promise<Held> =>
  hold(
    device,
    url,
    async () => {},
    async (route) => route.fulfill({ response: await route.fetch() }),
    1,
  );

// 端末への書き込みを、戻すまで全て失敗させる(容量の不足)。shared/test/memos.ts の failWrites と同じく、書いた後に取り消す
export async function failWrites(tab: Page): Promise<() => Promise<void>> {
  await tab.evaluate(() => {
    // 2度呼ばれても、本物を失わないように
    const put = (window.realPut ??= IDBObjectStore.prototype.put);
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      // 書いてすぐ締め切る(commit)書き込みも、取り消せるように(締め切った後は、abort が投げる)
      this.transaction.commit = () => {};
      request.addEventListener("success", () => this.transaction.abort());
      return request;
    };
  });
  return () =>
    tab.evaluate(() => {
      IDBObjectStore.prototype.put = window.realPut!;
    });
}

// 端末からの読み出しを、今から、読み直した後も、全て失敗させる。
// 返す関数を呼ぶと、次に読み直したときから元に戻る
export async function failReads(tab: Page): Promise<() => Promise<void>> {
  const fail = () => {
    IDBObjectStore.prototype.get = IDBObjectStore.prototype.getAll = () => {
      throw new DOMException("Reading fails on purpose", "UnknownError");
    };
  };
  await tab.evaluate(fail);
  const script = await tab.addInitScript(fail);
  return () => script.dispose();
}

// localStorage に書けない端末(サイトのデータを止めたブラウザ)。次に開くか読み直すときから
export async function blockLocalStorage(device: BrowserContext): Promise<void> {
  await device.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Blocked on purpose", "SecurityError");
    };
  });
}

// 新しい版への切り替えを失敗させる。読み直すと元に戻る。Service Worker の動く端末で使う
export async function failUpdates(tab: Page): Promise<void> {
  await tab.evaluate(() => {
    ServiceWorkerRegistration.prototype.update = () => Promise.reject(new Error("no update"));
  });
}

// タブの処理を times 倍遅くする(遅い端末)。返す関数を呼ぶと、元に戻す
export async function slowDown(tab: Page, times = 20): Promise<() => Promise<void>> {
  const devtools = await devtoolsOf(tab);
  await devtools.send("Emulation.setCPUThrottlingRate", { rate: times });
  return async () => {
    await devtools.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  };
}
