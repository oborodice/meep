import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import { onServer, stored } from "./contents.ts";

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
    ["/api/app/memos?since=0", "b"],
    ["/api/app/categories?since=0", "b"],
  ]);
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
    });
    await new Promise((resolve) => opening.addEventListener("success", resolve));
    opening.result.close();
  });
  expect(await stored(page.tab)).toEqual({
    memos: [{ from: "memos" }],
    categories: [{ from: "categories" }],
    outbox: [{ from: "outbox" }],
    images: ["imagesの鍵"],
    seqs: [{ from: "meta" }],
  });
});
