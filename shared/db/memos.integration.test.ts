import { describe, expect, it, vi } from "vitest";
import { MEMO_FIELDS } from "../api";
import { getMemo, getMemosByIds, getOutbox, onQueued, onWriteFailed, putMemo } from "../db";
import { entry, failNextWrite, memo, removeMemo, saveMemo, saveMemoSent } from "../test/memos";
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
    await expect(putMemo(memo("a", "直した"), ["body"])).resolves.toEqual({ kind: "gone" });
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
    expect(failed).not.toHaveBeenCalled();
    expect(queued).not.toHaveBeenCalled();
  });

  it("消した後に一部の項目だけで保存しても、消したメモは戻らず、送信待ちの delete も残る", async () => {
    await saveMemo(memo("a"));
    await removeMemo("a");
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
