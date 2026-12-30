// 書いている途中(カードの本文・カテゴリの名前)に、ほかの所を押したとき、1度目から効くこと。
// 離れると、カードの下の列が閉じる・空のカードが消える・足した名前の行が入る。押した瞬間に並びが動くと、離したときには押した物が動いていて、クリックが当たらない
// (いつまで待つかは、after-press のテストで確かめている)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { memo } from "#shared/test/memo";
import App from "./App.svelte";
import { TRASH, categoryRoute } from "./lib/nav/routes";
import { fakeCategories, resetCategories } from "./test/fake-categories.svelte";
import { resetDrafts } from "./test/fake-drafts.svelte";
import { fakeMemos, resetMemos } from "./test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "./test/fake-route.svelte";
import { resetSession } from "./test/fake-session.svelte";
import { resetSyncStatus } from "./test/fake-sync-status.svelte";
import { markHistory } from "./test/history";
import { centerOf } from "./test/point";
import { DOUBLE_CLICK_MS, pressAt } from "./test/press-at";
import { emulateTouchScreen } from "./test/touch";
import { NARROW, WIDE, setViewport } from "./test/viewport";
import { animationsDone, quietPeriod } from "./test/wait";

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
vi.mock("./lib/nav/route.svelte", async () => ({
  route: (await import("./test/fake-route.svelte")).fakeRoute,
}));

const bodies = page.getByRole("textbox", { name: "メモ", exact: true });
const cards = page.getByRole("article");
const doneButton = page.getByRole("button", { name: "完了" });
const addCategory = page.getByRole("button", { name: "カテゴリを追加" });
const nameInput = page.getByRole("textbox", { name: "カテゴリの名前" });
const trashLink = page.getByRole("link", { name: "ゴミ箱" });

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
});
afterEach(async () => {
  await mark.settled();
});

// キーとして届く文字にする(日本語の文字はキーなしで入り、すぐ続けて押すと、2度押しの2度目とみなされるため。stray-press.ts)
const NAME = "ryokou";

const press = (target: Locator, touch: boolean) =>
  pressAt(centerOf(target.element()), [0], { touch });

const DEVICES = [
  ["マウス", false],
  ["指", true],
] as const;

describe.each(DEVICES)("カードを書いている途中に、%sで下のカードを押したら", (_, touch) => {
  beforeEach(async () => {
    if (touch) await emulateTouchScreen();
    await setViewport(touch ? NARROW : WIDE);
    fakeMemos.list = ["a", "b", "c"].map((id) => memo(id, `メモ${id}`));
    // 本物と同じく、打った本文をメモに入れ、消したメモを一覧から外す
    fakeMemos.updateBody.mockImplementation((id: string, body: string) => {
      fakeMemos.list = fakeMemos.list.map((item) => (item.id === id ? { ...item, body } : item));
    });
    const drop = (id: string) => {
      fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
    };
    fakeMemos.moveToTrash.mockImplementation(drop);
    fakeMemos.deleteForever.mockImplementation(drop);
    await render(App);
  });

  describe.each([
    ["書き足した", "メモa、続き"],
    ["空にした", ""],
  ])("%sカードから", (_, text) => {
    beforeEach(async () => {
      await bodies.nth(0).fill(text);
      await expect.element(doneButton).toBeVisible();
    });

    it("「×」は、そのカードだけをゴミ箱に入れる。書いていたカードからは離れる", async () => {
      await press(page.getByRole("button", { name: "「メモb」を削除" }), touch);
      await expect.poll(() => fakeMemos.moveToTrash.mock.calls).toEqual([["b"]]);
      expect(fakeMemos.deleteForever.mock.calls).toEqual(text === "" ? [["a"]] : []);
      await expect.element(doneButton).not.toBeInTheDocument();
    });

    it("空いた所は、そのカードを書けるようにする", async () => {
      const box = cards.nth(1).element().getBoundingClientRect();
      const at = { x: box.left + box.width / 2, y: box.bottom - 4 };
      await pressAt(at, [0], { touch });
      // 空にしたカードは消え、押したカードが一番上になる
      const pressed = bodies.nth(text === "" ? 0 : 1);
      await expect.element(pressed).toHaveValue("メモb");
      await expect.element(pressed).toHaveFocus();
    });
  });
});

it("書いているカードの下の「×」を続けて2度押しても、そのカードだけをゴミ箱に入れる", async () => {
  await setViewport(WIDE);
  fakeMemos.list = ["a", "b", "c", "d"].map((id) => memo(id, `メモ${id}`));
  fakeMemos.moveToTrash.mockImplementation((id: string) => {
    fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
  });
  await render(App);
  await bodies.nth(0).click();
  await expect.element(doneButton).toBeVisible();
  const at = centerOf(page.getByRole("button", { name: "「メモb」を削除" }).element());
  await pressAt(at, [0, DOUBLE_CLICK_MS]);
  await quietPeriod();
  expect(fakeMemos.moveToTrash.mock.calls).toEqual([["b"]]);
});

describe.each(DEVICES)("新しいカテゴリの名前を書いている途中に、%sで", (_, touch) => {
  beforeEach(async () => {
    if (touch) await emulateTouchScreen();
    await setViewport(touch ? NARROW : WIDE);
    fakeCategories.list = [category("c1", "買い物")];
    fakeCategories.add.mockImplementation((name: string) => {
      const added = category("new", name);
      fakeCategories.list = [...fakeCategories.list, added];
      return added;
    });
    fakeRoute.current = categoryRoute("c1");
    await render(App);
    if (touch) {
      await page.getByRole("button", { name: "メニュー" }).click();
      await expect.element(page.getByRole("link", { name: "買い物" })).toHaveFocus();
      await animationsDone(document.body);
    }
    await addCategory.click();
    await userEvent.keyboard(NAME);
  });

  it("下の「ゴミ箱」を押したら、名前を足して、ゴミ箱に移る", async () => {
    await press(trashLink, touch);
    await expect.poll(() => fakeRoute.go.mock.calls).toEqual([[TRASH]]);
    expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith(NAME);
  });

  it("上のカテゴリの「削除」を押したら、名前を足してから、確かめの画面を出す", async () => {
    await press(page.getByRole("button", { name: "「買い物」を削除" }), touch);
    await expect
      .element(page.getByRole("dialog", { name: /^「買い物」を削除します/ }))
      .toBeVisible();
    await expect.element(nameInput).not.toBeInTheDocument();
    expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith(NAME);
  });
});

it("新しいカテゴリの名前を書いている途中に「ゴミ箱」を押し、ほかの所で離したら、名前だけを足して、画面は移らない", async () => {
  await setViewport(WIDE);
  await render(App);
  await addCategory.click();
  await userEvent.keyboard(NAME);
  const at = centerOf(trashLink.element());
  await pressAt(at, [0], { releaseAt: { x: at.x + 600, y: at.y } });
  await expect.poll(() => fakeCategories.add.mock.calls).toEqual([[NAME]]);
  await quietPeriod();
  expect(fakeRoute.go).not.toHaveBeenCalled();
});
