import { beforeEach, expect, it, type MockInstance, onTestFinished, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { page } from "vitest/browser";
import { unmount } from "svelte";
import { startSync } from "./lib/sync/sync";
import { fakeCategories, resetCategories } from "./test/fake-categories.svelte";
import { fakeMemos, resetMemos } from "./test/fake-memos.svelte";
import { resetSession } from "./test/fake-session.svelte";
import { resetRoute } from "./test/fake-route.svelte";
import { fakeSyncStatus, resetSyncStatus } from "./test/fake-sync-status.svelte";
import { quietPeriod } from "./test/wait";
import { start } from "./start";

// 画面(App)は本物を出し、App が読み込むアプリの部分を置き換える(App.browser.test.ts と同じ)。
// vi.mock はファイルの頭に移されて先に動き、上で読み込んだものはまだ使えないため、中で読み込む
vi.mock("./lib/auth/session.svelte", async () => ({
  session: (await import("./test/fake-session.svelte")).fakeSession,
}));
vi.mock("./lib/memos/memos.svelte", async () => ({
  memos: (await import("./test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("./lib/sync/sync-status.svelte", async () => ({
  syncStatus: (await import("./test/fake-sync-status.svelte")).fakeSyncStatus,
}));
vi.mock("./lib/categories/categories.svelte", async () => ({
  categories: (await import("./test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("./lib/sync/sync", () => ({ startSync: vi.fn(), resumeSync: vi.fn() }));
vi.mock("./lib/nav/route.svelte", async () => ({
  route: (await import("./test/fake-route.svelte")).fakeRoute,
}));

const memoInput = page.getByRole("textbox", { name: "メモを入力" });

let persisted: MockInstance<StorageManager["persisted"]>;
let persist: MockInstance<StorageManager["persist"]>;

// 保存データを消さないことを、ブラウザが既に許しているか(本物は、ブラウザの状態に左右されるため置き換える)
function storageIsPersisted(already: boolean) {
  persisted = vi.spyOn(navigator.storage, "persisted").mockResolvedValue(already);
  persist = vi.spyOn(navigator.storage, "persist").mockResolvedValue(true);
}

// アプリを始める(main.ts が呼ぶもの)。loadMemos・loadCategories は、メモ・カテゴリの読み込みの置き換え
// (既定では、すぐ読み込み終わる)。起動ごとに1回しか呼ばれないため、その1回だけ替える(次のテストに持ち越さないように)
function startApp({
  loadMemos,
  loadCategories,
}: { loadMemos?: () => Promise<void>; loadCategories?: () => Promise<void> } = {}) {
  if (loadMemos) fakeMemos.load.mockImplementationOnce(loadMemos);
  if (loadCategories) fakeCategories.load.mockImplementationOnce(loadCategories);
  const target = document.createElement("div");
  document.body.append(target);
  const app = start(target);
  onTestFinished(() => {
    unmount(app);
    target.remove();
  });
  return target;
}

beforeEach(() => {
  resetSession();
  resetRoute();
  resetMemos();
  resetCategories();
  resetSyncStatus();
  storageIsPersisted(false);
});

it("画面を渡された所に出し、同期を始める", async () => {
  const target = startApp();
  await expect.element(memoInput).toBeInTheDocument();
  expect(target).toContainElement(memoInput.element() as HTMLElement);
  expect(startSync).toHaveBeenCalledOnce();
});

it("保存済みのメモとカテゴリを読み込む", async () => {
  startApp();
  expect(fakeMemos.load).toHaveBeenCalledOnce();
  expect(fakeCategories.load).toHaveBeenCalledOnce();
});

it("読み込みが終わる前から、画面を出して書けるようにする(開いたらすぐ書けるように)", async () => {
  // 終わらない読み込み
  const never = () => new Promise<void>(() => {});
  startApp({ loadMemos: never, loadCategories: never });
  await expect.element(memoInput).toBeEnabled();
});

it.each([
  ["メモ", "loadMemos"],
  ["カテゴリ", "loadCategories"],
] as const)(
  "%sの読み込みに失敗しても、画面は出したまま、記録に残して知らせる",
  async (_, which) => {
    const error = silenceErrors();
    startApp({
      [which]: async () => {
        throw new Error("IndexedDB is broken");
      },
    });
    await expect.element(memoInput).toBeInTheDocument();
    await expect.poll(() => error).toHaveBeenCalledWith(new Error("IndexedDB is broken"));
    // 一覧が空に見えるだけにならないよう、読み込めなかったと知らせる(SyncStatus.svelte)
    expect(fakeSyncStatus.setLoadFailed).toHaveBeenCalledOnce();
  },
);

it("読み込めたら、読み込めなかったとは知らせない", async () => {
  startApp();
  await quietPeriod();
  expect(fakeSyncStatus.setLoadFailed).not.toHaveBeenCalled();
});

it("保存データを消さないよう、まだ許されていなければブラウザに頼む", async () => {
  startApp();
  await expect.poll(() => persist).toHaveBeenCalledOnce();
});

it("既に許されていれば、頼まない(ブラウザによっては、頼むたびに確認を出すため)", async () => {
  storageIsPersisted(true);
  startApp();
  await expect.poll(() => persisted).toHaveBeenCalledOnce();
  // 許されているかの答えを受け取った後まで待つ
  await quietPeriod();
  expect(persist).not.toHaveBeenCalled();
});
