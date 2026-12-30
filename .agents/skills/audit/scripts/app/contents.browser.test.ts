import { afterAll, afterEach, beforeAll, beforeEach, expect, it, onTestFinished } from "vitest";
import { onServer, putMemos, stored, untilStored } from "./contents.ts";
import { openSmallPage } from "../test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());
beforeEach(() => void (page.server.received.length = 0));
// 画面は全てのテストで同じものを使うため、置いたデータベースを、次のテストに残さない
afterEach(() =>
  page.tab.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const deleting = indexedDB.deleteDatabase("meep");
        deleting.addEventListener("success", () => resolve());
        deleting.addEventListener("blocked", () => reject(new Error("The database is still open")));
      }),
  ),
);

it("サーバにあるメモとカテゴリを、選んだ版の印で読む", async () => {
  const held = { memos: [{ id: "m1" }], categories: [{ id: "c1" }] };
  Object.assign(page.server.answer, { status: 200, body: JSON.stringify(held) });
  expect(await onServer(page.tab, "b")).toEqual(held);
  expect(page.server.received.map(({ url, headers }) => [url, headers["x-meep-build"]])).toEqual([
    ["/api/app/changes?categoriesSince=0&memosSince=0", "b"],
  ]);
});

it("サーバのメモが何ページにも分かれていれば、続きの番号から、最後まで読む", async () => {
  const pages: Record<string, object> = {
    "?categoriesSince=0&memosSince=0": {
      categories: [{ id: "c1" }],
      categoriesSeq: 3,
      memos: [{ id: "m1" }],
      memosSeq: 1,
      more: true,
    },
    "?categoriesSince=3&memosSince=1": {
      categories: [],
      categoriesSeq: 3,
      memos: [{ id: "m2" }],
      memosSeq: 2,
      more: false,
    },
  };
  await page.tab.route(/\/api\/app\/changes\?/, (route) =>
    route.fulfill({ json: pages[new URL(route.request().url()).search] }),
  );
  onTestFinished(() => page.tab.unrouteAll());
  expect(await onServer(page.tab)).toEqual({
    memos: [{ id: "m1" }, { id: "m2" }],
    categories: [{ id: "c1" }],
  });
});

it("サーバが断ったら、何もないとは答えずに投げる", async () => {
  Object.assign(page.server.answer, { status: 409, body: "Outdated" });
  await expect(onServer(page.tab)).rejects.toThrow("409 Outdated");
});

it("端末にデータベースがなければ、作らずに null を返す", async () => {
  expect(await stored(page.tab)).toBeNull();
  expect(await page.tab.evaluate(() => indexedDB.databases())).toEqual([]);
});

it("端末にあるものを、画像は鍵だけにして返す", async () => {
  await page.tab.evaluate(async () => {
    const opening = indexedDB.open("meep");
    opening.addEventListener("upgradeneeded", () => {
      for (const name of ["memos", "categories", "outbox", "images", "meta"])
        opening.result.createObjectStore(name).put({ from: name }, `${name}の鍵`);
      opening.transaction!.objectStore("meta").put({ from: "draft" }, "draft:a");
      opening.transaction!.objectStore("meta").put({ from: "unsaved" }, "unsaved:a");
      opening.transaction!.objectStore("meta").put(3, "memosSeq");
      opening.transaction!.objectStore("meta").put(1, "memosMore");
    });
    await new Promise((resolve) => opening.addEventListener("success", resolve));
    opening.result.close();
  });
  expect(await stored(page.tab)).toEqual({
    memos: [{ from: "memos" }],
    categories: [{ from: "categories" }],
    outbox: [{ from: "outbox" }],
    images: ["imagesの鍵"],
    seqs: [3],
    drafts: [{ from: "draft" }],
    unsaved: [{ from: "unsaved" }],
  });
});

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

it("端末に入れたメモと番号は、受け取ったものとして読み出せる", async () => {
  await page.tab.evaluate(async () => {
    const opening = indexedDB.open("meep");
    opening.addEventListener("upgradeneeded", () => {
      opening.result.createObjectStore("memos", { keyPath: "id" });
      for (const name of ["categories", "outbox", "images", "meta"])
        opening.result.createObjectStore(name);
    });
    await new Promise((resolve) => opening.addEventListener("success", resolve));
    opening.result.close();
  });
  const times = { createdAt: 1, updatedAt: 2, trashedAt: null };
  const memo = { id: "m1", body: "牛乳", ...times, categoryId: null, images: [] };
  await putMemos(page.tab, [memo], 7);
  expect(await stored(page.tab)).toMatchObject({ memos: [memo], seqs: [7] });
  await untilStored(page.tab, 7);
});
