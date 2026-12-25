// メモを memos 件持つサーバと、そこにサインインする遅い端末を用意する。画面を測るスクリプトが使う
import type { Page } from "playwright";
import { MINUTE_MS } from "#shared/time";
import * as app from "../../audit/scripts/app.ts";
import { intercept } from "../../audit/scripts/failures.ts";
import { drawImage } from "../../audit/scripts/files.ts";
import { fillD1 } from "./fill-d1.ts";
import { lastSeq, type Row } from "./large-data.ts";
import { observe, untilQuiet } from "./page-cost.ts";
import { slowDownToPhone } from "./phone-speed.ts";

// 遅くした画面で、多いメモを受け取り終えるまで待てる長さと、スクリプトごとあきらめるまで
const TIMEOUT_MS = 2 * MINUTE_MS;
const MINUTES = 15;
// カード。端末かサーバから読めるまで出ない
export const CARD = "[data-memo-id]";

export const scrollTo = (tab: Page, end: "top" | "bottom") =>
  tab.evaluate((end) => window.scrollTo(0, end === "top" ? 0 : document.body.scrollHeight), end);

// 本文がちょうど body のカードが出るまで待つ
export const untilShown = (tab: Page, body: string) =>
  tab.waitForFunction(
    ({ card, body }) =>
      [...document.querySelectorAll<HTMLTextAreaElement>(`${card} textarea`)].some(
        ({ value }) => value === body,
      ),
    { card: CARD, body },
  );

// サーバの行を、端末が持つ形(shared/memo.ts の Memo)にする
const memoOf = (row: Row) => ({
  id: row.id,
  body: row.body,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  trashedAt: row.trashed_at,
  categoryId: row.category_id,
  images: JSON.parse(String(row.images)) as unknown,
});

// 画面の中で動かす。端末のデータベース(shared/db.ts)に、メモと、どこまで受け取ったかを入れる
const putMemos = ({ memos, seq }: { memos: ReturnType<typeof memoOf>[]; seq: number }) =>
  new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open("meep");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(["memos", "meta"], "readwrite");
      for (const memo of memos) tx.objectStore("memos").put(memo);
      tx.objectStore("meta").put(seq, "memosSeq");
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  });

// 端末が、サーバの seq 番までの変更を保存し終えるまで待つ
export const untilStored = (tab: Page, seq: number) =>
  tab.evaluate(async (seq) => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await done(indexedDB.open("meep"));
    const storedSeq = () =>
      done<number | undefined>(db.transaction("meta").objectStore("meta").get("memosSeq"));
    while (((await storedSeq()) ?? 0) < seq) await new Promise((next) => setTimeout(next, 50));
    db.close();
  }, seq);

export type Opened = {
  url: string;
  // サーバの一番新しい番号
  seq: number;
  // 何も保存していない、新しい端末のタブ。まだ何も開いていない。
  // slow を false にすると、CPU を遅くしない
  newTab: (options?: { slow?: boolean }) => Promise<Page>;
  // 開いてサインインし、もう全てのメモを受け取った端末にして、読み直す。メモの多い端末での最初の受け取りは長くかかりうるため、
  // それを測らないときに使う
  signInFilled: (tab: Page) => Promise<void>;
};

// use を終えたら(失敗しても)、ブラウザとサーバを止める
export async function withApp<T>(
  port: number,
  memos: number,
  use: (opened: Opened) => Promise<T>,
): Promise<T> {
  const data = fillD1(memos, Date.now());
  const seq = lastSeq(data);
  const server = await app.startServer(port, { minutes: MINUTES });
  const browser = await app.startBrowser();
  async function newTab({ slow = true } = {}): Promise<Page> {
    const device = await app.newDevice(browser);
    device.setDefaultTimeout(TIMEOUT_MS);
    await observe(device);
    const tab = await device.newPage();
    // 画像の中身は R2 に置いていないため、どれにも同じ絵を返す。大きさは、縮めたサムネイルと同じ
    const { buffer } = await drawImage(tab, 400, 400, { type: "webp" });
    await device.route(/\/api\/app\/images\//, (route) =>
      route.fulfill({ body: buffer, contentType: "image/webp" }),
    );
    if (slow) await slowDownToPhone(tab);
    return tab;
  }
  async function signInFilled(tab: Page): Promise<void> {
    const live = data.memos.filter((row) => row.deleted_at === null).map(memoOf);
    // 入れて読み直すまでに、アプリが自分で全て受け取り始めないように
    const all = /\/api\/app\/memos\?since=0$/;
    const json = { memos: [], seq };
    const restore = await intercept(tab.context(), all, (route) => route.fulfill({ json }));
    await tab.goto(server.url);
    await app.signIn(tab);
    await tab.evaluate(putMemos, { memos: live, seq });
    await app.reloadWithServiceWorker(tab);
    await tab.locator(CARD).first().waitFor();
    await untilQuiet(tab);
    await restore();
  }
  try {
    return await use({ url: server.url, seq, newTab, signInFilled });
  } finally {
    await browser.close();
    await server.stop();
  }
}
