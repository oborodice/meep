// カテゴリの名前を書いている間に、ほかのこと(遅れて届いたカテゴリ・サインインの終わり・サインアウトの確かめ・画面の向き等)が起きても、
// 書いている名前を、勝手に保存せず、失わないこと。欄だけで分かることは、CategoryNameInput のテストで確かめている
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import App from "./App.svelte";
import { categoryRoute } from "./lib/nav/routes";
import { fakeCategories, resetCategories } from "./test/fake-categories.svelte";
import { resetDrafts } from "./test/fake-drafts.svelte";
import { resetMemos } from "./test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "./test/fake-route.svelte";
import { resetSession } from "./test/fake-session.svelte";
import { resetSyncStatus } from "./test/fake-sync-status.svelte";
import { markHistory } from "./test/history";
import { WIDE, setViewport } from "./test/viewport";

// vi.mock はファイルの頭に移されて先に動き、上で読み込んだものはまだ使えないため、中で読み込む
vi.mock("./lib/categories/categories.svelte", async () => ({
  categories: (await import("./test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("./lib/auth/session.svelte", async () => ({
  session: (await import("./test/fake-session.svelte")).fakeSession,
}));
vi.mock("./lib/memos/drafts.svelte", async () => ({
  drafts: (await import("./test/fake-drafts.svelte")).fakeDrafts,
}));
vi.mock("./lib/memos/memos.svelte", async () => ({
  memos: (await import("./test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("./lib/sync/sync-status.svelte", async () => ({
  syncStatus: (await import("./test/fake-sync-status.svelte")).fakeSyncStatus,
}));
vi.mock("./lib/sync/sync", () => ({ resumeSync: vi.fn(), syncNow: vi.fn() }));
vi.mock("./lib/auth/sign-out", () => ({ signOut: vi.fn() }));
vi.mock("./lib/nav/route.svelte", async () => ({
  route: (await import("./test/fake-route.svelte")).fakeRoute,
}));

const memoInput = page.getByRole("textbox", { name: "メモを入力" });
const addCategory = page.getByRole("button", { name: "カテゴリを追加" });
// 名前を変えるときは、後ろに「…」(変えるカテゴリの名前)が付くため、初めの文字で探す
const nameInput = page.getByRole("textbox", { name: /^カテゴリの名前/ });

// 引き出したサイドバーは、履歴に印を足し、消えるときに戻す。戻り終えるのを待つ
let mark: ReturnType<typeof markHistory>;
beforeEach(() => {
  resetSession();
  resetRoute();
  resetMemos();
  resetDrafts();
  resetCategories();
  resetSyncStatus();
  mark = markHistory();
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
});
afterEach(async () => {
  await mark.settled();
});

function expectNothingSaved() {
  expect(fakeCategories.add).not.toHaveBeenCalled();
  expect(fakeCategories.rename).not.toHaveBeenCalled();
}

it("開いたカテゴリが遅れて届いても(PC)、書く欄は選ばず、書いている名前のまま続けられる", async () => {
  await setViewport(WIDE);
  Object.assign(fakeCategories, { list: [], received: false });
  fakeRoute.current = categoryRoute("c1");
  await render(App);
  await addCategory.click();
  await userEvent.keyboard("ry");
  Object.assign(fakeCategories, { list: [category("c1", "買い物")], received: true });
  await expect.element(memoInput).toBeInTheDocument();
  await userEvent.keyboard("okou");
  await expect.element(nameInput).toHaveValue("ryokou");
  await expect.element(memoInput).toHaveValue("");
  expectNothingSaved();
});
