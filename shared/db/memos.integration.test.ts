import { describe, expect, it, vi } from "vitest";
import { MEMO_FIELDS } from "../api";
import {
  applyRemoteMemos,
  getMemosByIds,
  getOutbox,
  getUnsaved,
  keepUnsaved,
  onQueued,
  onWriteFailed,
  putMemo,
} from "../db";
import {
  entry,
  failNextWrite,
  getMemo,
  memo,
  remoteMemo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "../test/memos";
import { silenceErrors } from "../test/console";

describe("ID で読む(getMemosByIds)", () => {
  it("その ID のメモを読み、端末にないものは除く", async () => {
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));
    expect(await getMemosByIds(["b", "x", "a"])).toEqual([memo("b"), memo("a")]);
  });
});

describe("メモの保存(putMemo)", () => {
  it("変えた項目を渡すと、端末の今の行にその項目だけを重ねて書き、ほかの項目は今の行のまま残す", async () => {
    await saveMemoSent(memo("a", "前", { categoryId: "c1" }));
    const written = memo("a", "直した", { categoryId: "c1" });
    await expect(putMemo(memo("a", "直した", { trashedAt: 5 }), ["body"])).resolves.toEqual({
      kind: "written",
      memo: written,
    });
    expect(await getMemo("a")).toEqual(written);
  });

  it("端末にないメモを、一部の項目だけで保存しても、何も書かず、積まず、失敗とも知らせず、消された後だった(gone)と返す(ほかのタブや受け取りで消された後のため)", async () => {
    const failed = vi.fn();
    const queued = vi.fn();
    onWriteFailed(failed);
    onQueued(queued);
    await applyRemoteMemos([], 0);
    await expect(putMemo(memo("a", "直した"), ["body"])).resolves.toEqual({ kind: "gone" });
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
    expect(failed).not.toHaveBeenCalled();
    expect(queued).not.toHaveBeenCalled();
  });

  it("受け取り終えるまでは、端末になくても消されたとはせず、失敗とし、残した文字も捨てない(データベースを消された後に直した内容を、受け取った後に書き直せるように)", async () => {
    silenceErrors();
    const unsaved = { store: "memos", id: "a", text: "直した", updatedAt: 10 } as const;
    keepUnsaved(unsaved);
    await applyRemoteMemos([remoteMemo("b")], 1, true);
    await expect(putMemo(memo("a", "直した"), ["body"])).resolves.toEqual({ kind: "failed" });
    expect(await getUnsaved()).toEqual([unsaved]);

    await applyRemoteMemos([remoteMemo("a")], 2);
    await expect(putMemo(memo("a", "直した"), ["body"])).resolves.toMatchObject({
      kind: "written",
    });
  });

  it("消した後に一部の項目だけで保存しても、消したメモは戻らず、送信待ちの delete も残る", async () => {
    await saveMemo(memo("a"));
    await removeMemo("a");
    await applyRemoteMemos([], 0);
    await putMemo(memo("a", "直した"), ["body"]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });

  it("端末にないメモでも、全部の項目で保存すれば(新しいメモ)、書いて積む", async () => {
    await expect(putMemo(memo("a"), MEMO_FIELDS)).resolves.toEqual({
      kind: "written",
      memo: memo("a"),
    });
    expect(await getMemo("a")).toEqual(memo("a"));
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  it("メモの保存に失敗しても、投げずに終わる(失敗は、知らせて伝える)", async () => {
    silenceErrors();
    failNextWrite();
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "failed" });
  });
});
