import { beforeEach, expect, it, vi } from "vitest";

// 頼んだかをファイルの中に持つため、テストごとに読み込み直す(読み込み直せるよう、ブラウザではなく Node.js で動かす)
beforeEach(() => {
  vi.resetModules();
});

// ブラウザの保存を頼む仕組み(navigator.storage.persist)の代わりを置いてから読み込む
async function load(persist: () => Promise<boolean>) {
  vi.stubGlobal("navigator", { storage: { persist } });
  return (await import("./persist")).requestPersistentStorage;
}

it("ページを開いている間に、1回だけ頼む(何度呼んでも)", async () => {
  const persist = vi.fn(async () => true);
  const requestPersistentStorage = await load(persist);
  requestPersistentStorage();
  requestPersistentStorage();
  expect(persist).toHaveBeenCalledOnce();
});

it("頼むのに失敗しても投げず、記録する", async () => {
  const failure = new Error("failed");
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  (
    await load(async () => {
      throw failure;
    })
  )();
  await vi.waitFor(() => expect(error).toHaveBeenCalledExactlyOnceWith(failure));
});
