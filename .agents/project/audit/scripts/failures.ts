// 通信と保存の失敗を起こすための道具。返す関数を呼ぶと、元に戻る
// 同じ役目のものが、スキル(audit)の側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import type { BrowserContext, Page, Route } from "playwright";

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

// サーバが処理した後の応答を、release を呼ぶまで届けない(その間に、ほかの操作をはさむ)。arrived は、最初の応答が来るまで待つ。
// 画面は API_TIMEOUT_MS(画像は LARGE_TIMEOUT_MS。shared/api.ts)で待つのをやめる。
// 途中でタブを閉じると、止めていたものを、ブラウザが自分でサーバに送ることがあり、サーバには2度届く。
// 閉じずに離れる(about:blank に移る・読み直す)なら、止めたままになる
export async function holdAnswers(
  device: BrowserContext,
  url: UrlPattern,
): Promise<{ arrived: Promise<void>; release: () => Promise<void> }> {
  const { promise: released, resolve: letGo } = Promise.withResolvers<void>();
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
  const handling = new Set<Promise<void>>();
  const undo = await intercept(device, url, async (route) => {
    const handled = (async () => {
      const response = await route.fetch();
      arrive();
      await released;
      await route.fulfill({ response });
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

// localStorage に書けない端末(サイトのデータを止めたブラウザ)。次に開くか読み直すときから
export async function blockLocalStorage(device: BrowserContext): Promise<void> {
  await device.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Blocked on purpose", "SecurityError");
    };
  });
}
