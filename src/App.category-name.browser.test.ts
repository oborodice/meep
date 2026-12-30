// カテゴリの名前を書いている間に、ほかのこと(遅れて届いたカテゴリ・サインインの終わり・サインアウトの確かめ・画面の向き等)が起きても、
// 書いている名前を、勝手に保存せず、失わないこと。欄だけで分かることは、CategoryNameInput のテストで確かめている
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import App from "./App.svelte";
import { signOut, type SignOutResult } from "./lib/auth/sign-out";
import { categoryRoute } from "./lib/nav/routes";
import { fakeCategories, resetCategories } from "./test/fake-categories.svelte";
import { resetDrafts } from "./test/fake-drafts.svelte";
import { resetMemos } from "./test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "./test/fake-route.svelte";
import { fakeSession, resetSession } from "./test/fake-session.svelte";
import { resetSyncStatus } from "./test/fake-sync-status.svelte";
import { emulateMedia } from "./test/chromium";
import { allowFocusLoss } from "./test/focus-guard";
import { nextFrame } from "./test/frame";
import { gate } from "./test/gate";
import { isInert } from "./test/inert";
import { markHistory } from "./test/history";
import { holdKey } from "./test/hold-key";
import { setBrowserTextSize } from "./test/text-size";
import { NARROW, WIDE, setViewport } from "./test/viewport";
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
const addCategory = page.getByRole("button", { name: "カテゴリを追加" });
// 名前を変えるときは、後ろに「…」(変えるカテゴリの名前)が付くため、初めの文字で探す
const nameInput = page.getByRole("textbox", { name: /^カテゴリの名前/ });
const renameShopping = page.getByRole("button", { name: "「買い物」の名前を変更" });
const menuButton = page.getByRole("button", { name: "メニュー" });
const sidebar = page.getByRole("navigation", { name: "メニュー" });
const settingsButton = page.getByRole("button", { name: "設定" });
const signOutButton = page.getByRole("button", { name: "サインアウト" }).first();
const confirmSignOut = page.getByRole("dialog", { name: /^サインアウトします/ });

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

describe.each([
  ["足す", () => addCategory],
  ["変える", () => renameShopping],
])("%s名前を書いている途中に", (_, open) => {
  async function typeName() {
    await userEvent.click(open(), { force: true });
    await expect.element(nameInput).toHaveFocus();
    await nameInput.fill("りょ");
  }
  // 狭い画面で開き、サイドバーを引き出し終えるのを待つ
  async function openDrawer() {
    await setViewport(NARROW);
    await render(App);
    await menuButton.click();
    await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
    await expect.poll(() => sidebar.element().getBoundingClientRect().left).toBe(0);
  }
  // 広い画面にし、並びが変わって落ち着くのを待つ(引き出しが閉じ、後ろの中身を操作できるようになる)
  async function widen() {
    await setViewport(WIDE);
    await expect.poll(() => isInert(memoInput.element())).toBe(false);
    await nextFrame();
  }
  async function expectKept() {
    expectNothingSaved();
    await expect.element(nameInput).toHaveValue("りょ");
  }

  it("サインインが要るようになっても(401)、保存せず、サインインし直したら続きを書ける", async () => {
    await setViewport(WIDE);
    await render(App);
    await typeName();
    fakeSession.signInRequired = true;
    await expect.element(page.getByText("サインインが切れました。")).toBeVisible();
    await quietPeriod();
    fakeSession.signInRequired = false;
    await expect.element(nameInput).toHaveFocus();
    await expectKept();
  });

  it("未送信のメモを消してよいかの確かめが開いても、保存せず、閉じたら続きを書ける", async () => {
    await setViewport(WIDE);
    const signedOut = gate();
    vi.mocked(signOut).mockImplementationOnce(async (): Promise<SignOutResult> => {
      await signedOut.opened;
      return { kind: "unsent", count: 1, images: false, drafts: 0, ids: new Set(["a"]) };
    });
    await render(App);
    await settingsButton.click();
    await signOutButton.click();
    await confirmSignOut.getByRole("button", { name: "サインアウト" }).click();
    await typeName();
    signedOut.open();
    const question = page.getByRole("dialog", { name: /^未送信の/ });
    await expect.element(question).toBeVisible();
    await question.getByRole("button", { name: "キャンセル" }).click();
    await expect.element(nameInput).toHaveFocus();
    await expectKept();
  });

  it("選択を移さずに「メニュー」を押してサイドバーを閉じたら(読み上げソフト等)、書いた名前を保存する(自分で閉じたため)", async () => {
    // スマホを横にして、見えたまま広い画面になった後
    await openDrawer();
    await typeName();
    await widen();
    // 閉じたサイドバーと一緒に、選択もページの頭に落ちる(ここで確かめるのは、名前だけ)
    allowFocusLoss();
    (menuButton.element() as HTMLElement).click();
    const saved = () => [...fakeCategories.add.mock.calls, ...fakeCategories.rename.mock.calls];
    await expect.poll(() => saved().map((args) => args.at(-1))).toEqual(["りょ"]);
  });

  describe.each([
    ["ふつうの設定", "no-preference"],
    ["動きを減らす設定", "reduce"],
  ])("%sで", (_, value) => {
    it("画面が狭くなり、サイドバーごと隠れても、保存せず、広く戻したら残っている", async () => {
      await emulateMedia([{ name: "prefers-reduced-motion", value }]);
      await setViewport(WIDE);
      await render(App);
      await typeName();
      await setViewport(NARROW);
      await expect.element(menuButton).toHaveFocus();
      await setViewport(WIDE);
      await expect.element(nameInput).toBeVisible();
      await expectKept();
    });

    it("スマホを横にして戻し、引き出したサイドバーごと隠れても、保存せず、引き出せば残っている", async () => {
      await emulateMedia([{ name: "prefers-reduced-motion", value }]);
      await openDrawer();
      await typeName();
      await widen();
      await expect.element(nameInput).toHaveFocus();
      await setViewport(NARROW);
      await expect.element(menuButton).toHaveFocus();
      await menuButton.click();
      await expect.element(nameInput).toBeVisible();
      await expectKept();
    });
  });
});

it.each([
  ["動かして", "no-preference"],
  ["動かさずに(動きを減らす設定)", "reduce"],
])(
  "引き出したサイドバーを、スマホの「戻る」で%s閉じたら、書いた名前で足す(自分で離れたため)",
  async (_, value) => {
    await emulateMedia([{ name: "prefers-reduced-motion", value }]);
    await setViewport(NARROW);
    await render(App);
    await menuButton.click();
    await addCategory.click();
    await nameInput.fill("旅行");
    // 狭いまま向きや幅が変わっただけでは、隠れない
    await setViewport({ ...NARROW, width: NARROW.width + 100 });
    await nextFrame();
    history.back();
    await expect.element(menuButton).toHaveFocus();
    expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("旅行");
  },
);

it("ブラウザの文字を大きくしていても、サイドバーが隠れる幅まで画面が狭くなったら、保存せずに残す", async () => {
  await setBrowserTextSize(20);
  await setViewport({ ...WIDE, width: 1000 });
  await render(App);
  await addCategory.click();
  await nameInput.fill("りょ");
  // 境目は、文字の大きさに合わせて 960px になる
  await setViewport({ ...WIDE, width: 900 });
  await expect.element(menuButton).toHaveFocus();
  await quietPeriod();
  expectNothingSaved();
});

it("画面が狭くなって残った入力欄に戻ってから、サイドバーを閉じたら、書いた名前で足す(自分で離れたため)", async () => {
  await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await setViewport(WIDE);
  await render(App);
  await addCategory.click();
  await nameInput.fill("旅行");
  await setViewport(NARROW);
  await expect.element(menuButton).toHaveFocus();
  await menuButton.click();
  await nameInput.click();
  history.back();
  await expect.element(menuButton).toHaveFocus();
  expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("旅行");
});

it("引き出したサイドバーの名前の入力欄で Esc を押し続けても、入力欄だけを閉じる。押し直せば、サイドバーも閉じる", async () => {
  await setViewport(NARROW);
  await render(App);
  await menuButton.click();
  await addCategory.click();
  await expect.element(nameInput).toHaveFocus();
  // 欄が閉じてから、繰り返しを届ける
  await holdKey("Escape", 5, { beforeRepeats: tick });
  await expect.element(addCategory).toHaveFocus();
  await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
  await holdKey("Escape", 0);
  await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
});
