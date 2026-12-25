import { afterEach, beforeEach, expect, it } from "vitest";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import { untilStored } from "./open-app.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeEach(async () => {
  page = await openSmallPage();
});
afterEach(() => page.close());

// アプリが、seq 番までの変更を保存したことにする
const store = (seq: number) =>
  page.tab.evaluate(
    (seq) =>
      new Promise<void>((resolve) => {
        const opening = indexedDB.open("meep");
        opening.onupgradeneeded = () => opening.result.createObjectStore("meta");
        opening.onsuccess = () => {
          const db = opening.result;
          const tx = db.transaction("meta", "readwrite");
          tx.objectStore("meta").put(seq, "memosSeq");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
    seq,
  );

it("最後の番号まで保存されるまで待つ。途中まででは終わらない", async () => {
  await store(4);
  let ended = false;
  const waiting = untilStored(page.tab, 5).then(() => (ended = true));
  await page.tab.waitForTimeout(300);
  expect(ended).toBe(false);
  await store(5);
  await waiting;
});
