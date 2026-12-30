// サインアウトの最中に画面全体を使えなくすることと、サインアウトできなかったときに元に戻すこと。
// サーバとのやり取り・端末のデータを消すことは、signOut のテストで確かめている
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import App from "./App.svelte";
import { signOut, type SignOutResult } from "./lib/auth/sign-out";
import { resetCategories } from "./test/fake-categories.svelte";
import { resetDrafts } from "./test/fake-drafts.svelte";
import { resetMemos } from "./test/fake-memos.svelte";
import { resetRoute } from "./test/fake-route.svelte";
import { fakeSession, resetSession } from "./test/fake-session.svelte";
import { resetSyncStatus } from "./test/fake-sync-status.svelte";
import { markHistory } from "./test/history";
import { isInert } from "./test/inert";
import { centerOf } from "./test/point";
import { scrollPageTo } from "./test/scroll";
import { quietPeriod } from "./test/wait";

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
const settingsButton = page.getByRole("button", { name: "設定" });
const signOutButton = page.getByRole("button", { name: "サインアウト" });
const signInForm = page.getByLabelText("パスフレーズ");
const interruption = page.getByText("サインインが切れました。再度サインインしてください。");

let mark: ReturnType<typeof markHistory>;
beforeEach(() => {
  resetSession();
  resetRoute();
  resetMemos();
  resetDrafts();
  resetCategories();
  resetSyncStatus();
  mark = markHistory();
});
afterEach(() => mark.settled());

const signingOut = page.getByRole("dialog", { name: "サインアウトしています…" });
// 設定のメニュー(歯車の吹き出しも popover のため、名前で探す)
const menu = () => document.querySelector<HTMLElement>('[popover][aria-label="設定"]')!;

// before を行ってから、メニューを開いてサインアウトを進め、終わるのを待たせる。終わらせる関数を返す(signOut と同じく、終わるときに signingOut を下ろす)
async function startSignOut(before = async () => {}): Promise<(result: SignOutResult) => void> {
  const { promise, resolve } = Promise.withResolvers<SignOutResult>();
  vi.mocked(signOut).mockImplementationOnce(async () => {
    fakeSession.signingOut = true;
    const result = await promise;
    fakeSession.signingOut = false;
    return result;
  });
  await render(App);
  await before();
  await settingsButton.click();
  await signOutButton.click();
  await page
    .getByRole("dialog", { name: /^サインアウトします/ })
    .getByRole("button", { name: "サインアウト" })
    .click();
  await expect.element(signingOut).toBeVisible();
  return resolve;
}

// Tab でも Shift+Tab でも、後ろへ移れない(モーダルでなければ、画面を覆っていても移れてしまう)
async function expectNotReachable() {
  for (const key of [
    "{Tab}",
    "{Shift>}{Tab}{/Shift}",
    "{Shift>}{Tab}{/Shift}",
    "{Shift>}{Tab}{/Shift}",
  ]) {
    await userEvent.keyboard(key);
    expect(document.activeElement?.closest("header, main, nav")).toBeNull();
  }
}

it("サインアウトの最中は、「サインアウトしています…」の画面を選んで読み上げさせ、設定のメニューは閉じる。後ろは、押すことも、Tab で移ることもできない", async () => {
  await startSignOut();
  await expect.element(signingOut).toHaveFocus();
  expect(menu().matches(":popover-open")).toBe(false);
  await expectNotReachable();
  const { x, y } = centerOf(memoInput.element());
  expect(document.elementFromPoint(x, y)?.closest("dialog")).toBe(signingOut.element());
});

it("Esc を何度押しても、閉じない(一瞬も閉じない)", async () => {
  await startSignOut();
  const closed = vi.fn();
  signingOut.element().addEventListener("close", closed);
  for (let i = 0; i < 3; i++) await userEvent.keyboard("{Escape}");
  await quietPeriod();
  expect(closed).not.toHaveBeenCalled();
  await expect.element(signingOut).toHaveFocus();
});

it("閉じるのを止められないブラウザ(Safari 等)で閉じても、開き直す", async () => {
  await startSignOut();
  const dialog = signingOut.element() as HTMLDialogElement;
  dialog.close();
  expect(dialog.open).toBe(false);
  await expect.poll(() => dialog.open).toBe(true);
  await expect.element(signingOut).toHaveFocus();
  await expectNotReachable();
});

it.each([
  ["Tab で外へ移ると、メニューを閉じる", "{Tab}"],
  ["Esc では、メニューを閉じ、歯車に戻る", "{Escape}"],
])("できなければ、設定のメニューを開き直して伝え、サインアウトを選ぶ。%s", async (_, key) => {
  const finish = await startSignOut();
  finish({ kind: "failed" });
  await expect.element(page.getByText(/^サインアウトできませんでした/)).toBeVisible();
  await expect.element(signingOut).not.toBeInTheDocument();
  expect(menu().matches(":popover-open")).toBe(true);
  await expect.element(signOutButton).toHaveFocus();
  await userEvent.keyboard(key);
  await expect.poll(() => menu().matches(":popover-open")).toBe(false);
  if (key === "{Escape}") await expect.element(settingsButton).toHaveFocus();
});

it("一覧の途中でできなくても、設定のメニューを開き直しても、Esc で閉じても、ページは動かない", async () => {
  const finish = await startSignOut();
  document.querySelector("main")!.style.height = "3000px";
  scrollPageTo(1000);
  finish({ kind: "failed" });
  await expect.element(signOutButton).toHaveFocus();
  expect(window.scrollY).toBe(1000);
  await userEvent.keyboard("{Escape}");
  await expect.element(settingsButton).toHaveFocus();
  expect(window.scrollY).toBe(1000);
});

it("送れていないものが残っていたら、消してよいかを確かめ、やめたら、書きかけはそのままで、また書ける", async () => {
  const finish = await startSignOut(() => userEvent.fill(memoInput, "書きかけ"));
  finish({ kind: "unsent", count: 0, images: false, drafts: 1 });
  const question = page.getByRole("dialog", { name: /^書きかけのメモが1件あります/ });
  await expect.element(question).toBeVisible();
  await question.getByRole("button", { name: "キャンセル" }).click();
  await expect.element(signOutButton).toHaveFocus();
  await userEvent.click(memoInput);
  await expect.element(memoInput).toHaveFocus();
  await expect.element(memoInput).toHaveValue("書きかけ");
});

it("サインインが要るようになったら(401)、サインイン画面だけを出し、使えるようにする", async () => {
  const finish = await startSignOut();
  Object.assign(fakeSession, { signInRequired: true, signingOut: false });
  await expect.element(interruption).toHaveFocus();
  await expect.element(signingOut).not.toBeInTheDocument();
  finish({ kind: "signInRequired" });
  await quietPeriod();
  expect(isInert(signInForm.element())).toBe(false);
  fakeSession.signInRequired = false;
  await expect.element(memoInput).toBeVisible();
  await quietPeriod();
  expect(menu().matches(":popover-open")).toBe(false);
  expect(document.querySelector("dialog[open]")).toBeNull();
});

it("サーバではサインアウトが済んでいたと、後で分かったら、消し終えて読み込み直すまで、サインイン画面を出さずに、使えなくする", async () => {
  await render(App);
  Object.assign(fakeSession, { signInRequired: true, finishingSignOut: true });
  await expect.element(signingOut).toHaveFocus();
  await expect.element(signInForm).not.toBeInTheDocument();
  await expectNotReachable();
});
