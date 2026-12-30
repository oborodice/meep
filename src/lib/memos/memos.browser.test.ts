import { openDB } from "idb";
import { afterEach, expect, it, vi } from "vitest";
import { DB_NAME } from "#shared/db";
import { memos } from "./memos.svelte";
import { loadImage } from "../images/load";
import { attached } from "../../test/images";

// メモの層のほとんどは、端末の結合テスト(Node.js と fake-indexeddb)で確かめている。
// ここでは、本物のブラウザの IndexedDB で動きが変わりうることだけを確かめる。
// 使うのは、テスト用のブラウザの中のデータベース(アプリを開いたブラウザのものとは別)。テストごとに中身を空にする
afterEach(async () => {
  const db = await openDB(DB_NAME);
  for (const store of db.objectStoreNames) await db.clear(store);
  db.close();
});

it("付け足した画像は、すぐに(保存を待たずに)端末から読める。サーバには聞かない(カードのサムネイルが、付けた直後に読むため)", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 500 }));
  vi.stubGlobal("fetch", fetch);
  const memo = memos.add("本文");
  memos.addImages(memo.id, [attached("x")]);
  const [{ id }] = memos.list.find(({ id: memoId }) => memoId === memo.id)!.images;
  expect(await (await loadImage(memo.id, id, "thumb"))?.text()).toBe("x-thumb");
  expect(fetch).not.toHaveBeenCalled();
});
