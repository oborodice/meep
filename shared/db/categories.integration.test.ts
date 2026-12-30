import { describe, expect, it, vi } from "vitest";
import {
  applyRemoteMemos,
  applyRemoteCategories,
  getAllCategories,
  getAllMemos,
  getCategory,
  getOutbox,
  getSeq,
  getUnsaved,
  keepUnsaved,
  onQueued,
  putCategory,
} from "../db";
import {
  category,
  deletedCategory,
  remoteCategory,
  removeCategory,
  saveCategory,
} from "../test/categories";
import { silenceErrors } from "../test/console";
import { entry } from "../test/memos";

describe("カテゴリの保存(putCategory)", () => {
  // 読むと、返事を待つ間に画面がなくなったとき(足してすぐ読み込み直した等)に、残らないため
  it("新しいカテゴリは、何も読まずに書いて積み、送る処理に知らせる", async () => {
    const reads = (["get", "getKey", "getAll"] as const).map((read) =>
      vi.spyOn(IDBObjectStore.prototype, read).mockImplementation(() => {
        throw new Error(`Unexpected ${read}`);
      }),
    );
    const queued = vi.fn();
    onQueued(queued);
    const before = Date.now();
    await expect(putCategory(category("c"), true)).resolves.toBe("written");
    for (const read of reads) read.mockRestore();
    expect(await getCategory("c")).toEqual(category("c"));
    const outbox = await getOutbox();
    expect(outbox).toEqual([entry("c", "put", "categories")]);
    expect(outbox[0].queuedAt).toBeGreaterThanOrEqual(before);
    expect(queued).toHaveBeenCalledOnce();
  });

  it("端末にないカテゴリは、新しいカテゴリでなければ、何も書かず、積まず、消された後だった(gone)と返す(消したカテゴリを戻さず、送信待ちの delete も残す)", async () => {
    const queued = vi.fn();
    await saveCategory(category("c"));
    await removeCategory("c");
    await applyRemoteCategories([], 0);
    onQueued(queued);
    await expect(putCategory(category("c", "直した"), false)).resolves.toBe("gone");
    expect(await getCategory("c")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("c", "delete", "categories")]);
    expect(queued).not.toHaveBeenCalled();
  });

  it("受け取り終えるまでは、端末になくても消されたとはせず、失敗とし、残した文字も捨てない", async () => {
    silenceErrors();
    const unsaved = { store: "categories", id: "c", text: "直した", updatedAt: 10 } as const;
    keepUnsaved(unsaved);
    await expect(putCategory(category("c", "直した"), false)).resolves.toBe("failed");
    expect(await getUnsaved()).toEqual([unsaved]);
  });

  it("端末にあるカテゴリは、新しいカテゴリでなくても書く", async () => {
    await saveCategory(category("c"));
    await expect(putCategory(category("c", "直した"), false)).resolves.toBe("written");
    expect(await getCategory("c")).toEqual(category("c", "直した"));
  });
});

// カテゴリは、メモと同じ仕組み(送信待ち・受け取りの決まり)で保存する。ここでは、カテゴリのストアと番号に入ることを確かめる
describe("カテゴリ", () => {
  it("保存すると、カテゴリと、カテゴリの送信待ち(put)が残る。消すと delete になる", async () => {
    await saveCategory(category("c", "買い物"));
    expect(await getCategory("c")).toEqual(category("c", "買い物"));
    expect(await getOutbox()).toEqual([entry("c", "put", "categories")]);

    await removeCategory("c");
    expect(await getCategory("c")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("c", "delete", "categories")]);
  });

  it("受け取ったカテゴリを保存・削除し、番号はメモと別に覚える", async () => {
    await applyRemoteMemos([], 3);
    await applyRemoteCategories([remoteCategory("gone")], 4);

    const applied = await applyRemoteCategories(
      [remoteCategory("new"), deletedCategory("gone")],
      10,
    );
    expect(applied).toEqual({ saved: [category("new")], deleted: ["gone"] });
    expect(await getAllCategories()).toEqual([category("new")]);
    expect(await getSeq("categories")).toBe(10);
    expect(await getSeq("memos")).toBe(3);
    // メモのストアには入れない
    expect(await getAllMemos()).toEqual([]);
  });

  it("送信待ちのあるカテゴリは、受け取った内容で上書きしない", async () => {
    await saveCategory(category("c", "手元の名前"));
    const applied = await applyRemoteCategories([remoteCategory("c", "サーバの名前")], 1);

    expect(applied.saved).toEqual([]);
    expect(await getCategory("c")).toEqual(category("c", "手元の名前"));
  });
});
