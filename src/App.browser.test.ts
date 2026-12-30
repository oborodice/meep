import { APP_NAME } from "./lib/app-name";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Memo } from "#shared/memo";
import { memo, memoImage } from "#shared/test/memo";
import App from "./App.svelte";
import { announce } from "./lib/ui/Announcer.svelte";
import { THEME_KEY } from "./lib/theme/theme";
import { resetDrafts } from "./test/fake-drafts.svelte";
import { fakeMemos, resetMemos } from "./test/fake-memos.svelte";
import { category } from "#shared/test/categories";
import { ALL, TRASH, categoryRoute } from "./lib/nav/routes";
import { saveSidebarOpen } from "./lib/nav/sidebar-open";
import { STEP } from "./lib/memos/IncrementalList.svelte";
import { THUMBNAIL_SLOTS } from "./lib/memos/card/CardThumbnails.svelte";
import { fakeCategories, resetCategories } from "./test/fake-categories.svelte";
import { fakeRoute, resetRoute } from "./test/fake-route.svelte";
import { fakeSession, resetSession } from "./test/fake-session.svelte";
import { fakeSyncStatus, resetSyncStatus } from "./test/fake-sync-status.svelte";
import { scrollToBottom } from "./test/scroll";
import { markHistory } from "./test/history";
import { holdKey } from "./test/hold-key";
import { signOut, type SignOutResult } from "./lib/auth/sign-out";
import { imageFile, png, webp } from "./test/images";
import { isOnPicture } from "./lib/images/viewer/picture-hit";
import { tellNotAttached } from "./lib/images/attach/NotAttached.svelte";
import { viewer } from "./lib/images/viewer/viewer.svelte";
import { drag, dropFiles } from "./test/drop";
import { isInert } from "./test/inert";
import { noticeBox } from "./test/notice";
import { normalSpeedAnimations } from "./test/chromium";
import { NARROW, NARROWEST_WIDE, WIDE, WIDEST_NARROW, setViewport } from "./test/viewport";
import { REAL_RESIZE_WAIT, animationsDone, queuedDone, quietPeriod } from "./test/wait";
import { applyTextSpacing } from "./test/text-spacing";
import { overlaps } from "./test/overlaps";
import { pressArea } from "./test/press-area";
import { centerOf } from "./test/point";
import { DOUBLE_CLICK_MS, HOLD_MS, ON_PURPOSE_MS, pressAt } from "./test/press-at";
import { setBrowserTextSize } from "./test/text-size";
import { emulateTouchScreen, fakeTouchPointer } from "./test/touch";

// 中の部品は本物を組み込み、部品が読み込むアプリの部分を置き換える。値を変えると画面に伝わる置き換えは、
// vi.mock がファイルの頭に移されて先に動き、上で読み込んだものはまだ使えないため、中で読み込む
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
vi.mock("./lib/images/load", () => ({ loadImage: vi.fn(async () => webp()) }));
vi.mock("./lib/nav/route.svelte", async () => ({
  route: (await import("./test/fake-route.svelte")).fakeRoute,
}));
// マウスが主の端末(PC)か。ふだんは本物のまま(テストのブラウザは PC)で、スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("./lib/focus/pointer", { spy: true });

const signInForm = page.getByLabelText("パスフレーズ");
// 使っている途中にサインイン画面に切り替わったと伝える文
const interruption = page.getByText("サインインが切れました。再度サインインしてください。");
const memoInput = page.getByRole("textbox", { name: "メモを入力" });
const memoCards = page.getByRole("textbox", { name: "メモ", exact: true });
const themeSelect = page.getByRole("combobox", { name: "テーマ" });
const syncNotice = page.getByText(/^オフラインです/);
// 画面が古いと伝える知らせの文(更新ボタンを含む)
const outdatedNotice = page.getByText(/^新しいバージョン/);
const undoButton = page.getByRole("button", { name: "元に戻す" });
const doneButton = page.getByRole("button", { name: "完了" });
const syncButton = page.getByRole("button", { name: "同期" });
const menuButton = page.getByRole("button", { name: "メニュー" });
const settingsButton = page.getByRole("button", { name: "設定" });
const signOutButton = page.getByRole("button", { name: "サインアウト" });
const noMemos = page.getByText("メモはまだありません。上の欄から追加すると、ここに並びます。");
const emptyTrash = page.getByText("ゴミ箱は空です。");

beforeEach(() => {
  resetSession();
  resetRoute();
  resetMemos();
  resetDrafts();
  resetCategories();
  resetSyncStatus();
});

// 大きく見る画面・狭い画面で引き出したサイドバーは、履歴に印を足し、消えるときに戻す。
// 戻り終えるのを待つ(待たないと、次のテストで足した印が戻されてしまう)
let mark: ReturnType<typeof markHistory>;
beforeEach(() => {
  mark = markHistory();
});
afterEach(async () => {
  await mark.settled();
});

// 本物と同じく、カードに打った本文をメモに入れる
function storeTypedBody() {
  fakeMemos.updateBody.mockImplementation((id: string, body: string) => {
    fakeMemos.list = fakeMemos.list.map((item) => (item.id === id ? { ...item, body } : item));
  });
}

// 同期の知らせと「元に戻す」の知らせが、出るはずの状態にする(送れていないメモと、ゴミ箱に入れた直後のメモがある)
function noticesAreDue() {
  Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
  fakeMemos.justTrashed = "x";
}

describe("サインインが要るとき", () => {
  it("サインイン画面だけを出し、メモの入力欄・一覧・知らせ・同期ボタン・メニューは出さない", async () => {
    fakeSession.signInRequired = true;
    fakeMemos.list = [memo("a", "メモA")];
    noticesAreDue();
    await render(App);
    await expect.element(signInForm).toBeInTheDocument();
    await expect.element(memoInput).not.toBeInTheDocument();
    await expect.element(memoCards).not.toBeInTheDocument();
    await expect.element(syncNotice).not.toBeInTheDocument();
    await expect.element(undoButton).not.toBeInTheDocument();
    await expect.element(syncButton).not.toBeInTheDocument();
    await expect.element(menuButton).not.toBeInTheDocument();
  });

  it("ほかのタブでテーマを選び直したら、サインイン画面にも当てる(テーマの選択欄がなくても)", async () => {
    fakeSession.signInRequired = true;
    await render(App);
    localStorage.setItem(THEME_KEY, "dark");
    dispatchEvent(new StorageEvent("storage", { key: THEME_KEY }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  // 広い画面で、幅が 384px で止まることも見る(既定の 414px の幅では、余白を除くと 384px に届かないため)
  it("サインイン画面は、画面の上下と左右の真ん中に置き、広い画面でも幅は 384px まで", async () => {
    fakeSession.signInRequired = true;
    await setViewport(WIDE);
    await render(App);
    await expect.element(signInForm).toBeVisible();
    const form = signInForm.element().closest("form")!.getBoundingClientRect();
    expect(form.width).toBe(384);
    expect(form.left).toBeCloseTo(window.innerWidth - form.right, 0);
    expect(form.top).toBeCloseTo(window.innerHeight - form.bottom, 0);
  });

  it("狭い画面(スマホ)では、サインイン画面を、画面の余白(16px)の内側いっぱいの幅にする", async () => {
    fakeSession.signInRequired = true;
    await render(App);
    await expect.element(signInForm).toBeVisible();
    const form = signInForm.element().closest("form")!.getBoundingClientRect();
    expect(form.left).toBe(16);
    expect(window.innerWidth - form.right).toBe(16);
  });
});

describe("サインインが要らないとき", () => {
  it("入力欄・メモごとのカード・知らせ・同期ボタン・メニューを出し、サインイン画面は出さない", async () => {
    fakeMemos.list = [memo("a", "メモA"), memo("b", "メモB")];
    noticesAreDue();
    await render(App);
    await expect.element(memoInput).toBeInTheDocument();
    await expect.element(syncNotice).toBeInTheDocument();
    await expect.element(undoButton).toBeInTheDocument();
    await expect.element(syncButton).toBeInTheDocument();
    await expect.element(menuButton).toBeInTheDocument();
    await expect.element(memoCards.nth(0)).toHaveValue("メモA");
    await expect.element(noMemos).not.toBeInTheDocument();
    await expect.element(memoCards.nth(1)).toHaveValue("メモB");
    await expect.element(signInForm).not.toBeInTheDocument();
  });

  it("カードを削除したら「元に戻す」を選び、押したら、戻したカードを選ぶ(画面に戻ってから)", async () => {
    const a = memo("a", "メモA");
    fakeMemos.list = [a, memo("b", "メモB")];
    // 本物と同じく、ゴミ箱に入れたら一覧から外して取り消しを出し、戻したら一覧に戻して取り消しを消す
    fakeMemos.moveToTrash.mockImplementationOnce((id: string) => {
      fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
      fakeMemos.justTrashed = id;
    });
    fakeMemos.undoTrash.mockImplementationOnce(() => {
      fakeMemos.list = [a, ...fakeMemos.list];
      fakeMemos.justTrashed = null;
    });
    await render(App);
    await page.getByRole("button", { name: "「メモA」を削除" }).click();
    await expect.element(undoButton).toHaveFocus();
    await undoButton.click();
    await expect.element(memoCards.nth(0)).toHaveFocus();
    await expect.element(memoCards.nth(0)).toHaveValue("メモA");
  });

  it.each([
    ["復元", async () => {}],
    [
      "完全削除",
      // 確かめの画面は、閉じると開いたボタンを選び直すが、そのボタンはカードごと消える
      () => page.getByRole("button", { name: "完全に削除", exact: true }).click(),
    ],
  ])("ゴミ箱のカードを「%s」で消したら、隣のカードを選ぶ", async (name, confirm) => {
    fakeRoute.current = TRASH;
    fakeMemos.trashed = [
      memo("a", "メモA", { trashedAt: 2 }),
      memo("b", "メモB", { trashedAt: 1 }),
    ];
    // 本物と同じく、ゴミ箱の一覧から外す
    const leave = (id: string) => {
      fakeMemos.trashed = fakeMemos.trashed.filter((item) => item.id !== id);
    };
    fakeMemos.restore.mockImplementationOnce(leave);
    fakeMemos.deleteForever.mockImplementationOnce(leave);
    await render(App);
    await page.getByRole("button", { name: `「メモA」を${name}` }).click();
    await confirm();
    await expect.element(memoCards.nth(0)).toHaveValue("メモB");
    await expect.element(memoCards.nth(0)).toHaveFocus();
  });

  it.each([
    ["復元", async () => {}],
    ["完全削除", () => page.getByRole("button", { name: "完全に削除", exact: true }).click()],
  ])(
    "ゴミ箱の最後のカードを「%s」で消したら、空になったと伝える文言を選ぶ",
    async (name, confirm) => {
      fakeRoute.current = TRASH;
      fakeMemos.trashed = [memo("a", "メモA", { trashedAt: 1 })];
      const leave = () => {
        fakeMemos.trashed = [];
      };
      fakeMemos.restore.mockImplementationOnce(leave);
      fakeMemos.deleteForever.mockImplementationOnce(leave);
      await render(App);
      await page.getByRole("button", { name: `「メモA」を${name}` }).click();
      await confirm();
      await expect.element(emptyTrash).toBeVisible();
      // 文ごとの行ではなく、文言全体を選ぶ
      await expect.poll(() => document.activeElement).toBe(emptyTrash.element().closest("p"));
    },
  );

  // 取り消しの知らせは画面を移っても残るため、ゴミ箱の画面でも押せる。戻したカードはゴミ箱から消え、選べない
  async function undoInTrash(ids: string[]) {
    fakeRoute.current = TRASH;
    fakeMemos.trashed = ids.map((id) => memo(id, `メモ${id.toUpperCase()}`, { trashedAt: 1 }));
    fakeMemos.justTrashed = "b";
    // 本物と同じく、戻したらゴミ箱の一覧から外して取り消しを消す
    fakeMemos.undoTrash.mockImplementationOnce(() => {
      fakeMemos.trashed = fakeMemos.trashed.filter((item) => item.id !== "b");
      fakeMemos.justTrashed = null;
    });
    await render(App);
    await undoButton.click();
  }

  it("ゴミ箱の画面で「元に戻す」を押したら、戻したカードの隣を選ぶ", async () => {
    await undoInTrash(["a", "b", "c"]);
    await expect.element(memoCards.nth(1)).toHaveValue("メモC");
    await expect.element(memoCards.nth(1)).toHaveFocus();
  });

  it("ゴミ箱の画面で、最後のカードを「元に戻す」で戻したら、空になったと伝える文言を選ぶ", async () => {
    await undoInTrash(["b"]);
    await expect.element(emptyTrash).toBeVisible();
    await expect.poll(() => document.activeElement).toBe(emptyTrash.element().closest("p"));
  });

  it("設定のメニューで、テーマを選べ、サインアウトできる", async () => {
    await render(App);
    await settingsButton.click();
    await expect.element(themeSelect).toBeVisible();
    await expect.element(signOutButton).toBeVisible();
  });

  it("メニューのサインアウトを押すと確かめを出し、やめてもメニューは開いたまま(確かめの画面がメニューの中にあっても閉じない)", async () => {
    await render(App);
    await settingsButton.click();
    await signOutButton.click();
    const dialog = page.getByRole("dialog", { name: /^サインアウトします/ });
    await expect.element(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "キャンセル" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(signOutButton).toBeVisible();
  });

  // 狭い画面(スマホ)では詰める(1画面に出せるメモを増やし、本文の幅も広げるため)
  it.each([
    ["狭い画面(767px まで)", 12, 8, 12, WIDEST_NARROW],
    ["広い画面(768px から)", 16, 16, 0, NARROWEST_WIDE],
  ] as const)(
    "%sでは、列の周りの余白・書く欄と一覧の間を%ipx、書く欄とカードの内側の余白を%ipx、選んだカードの日時の右に足す余白を%ipxにする",
    async (_, space, inner, beside, size) => {
      await setViewport(size);
      fakeMemos.list = [memo("a", "メモA")];
      await render(App);
      await expect.element(memoCards).toBeVisible();
      const column = page.getByRole("main").element().getBoundingClientRect();
      const form = memoInput.element().closest("form")!.getBoundingClientRect();
      const card = memoCards.element().closest("article")!.getBoundingClientRect();
      const add = page.getByRole("button", { name: "追加" }).element().getBoundingClientRect();
      const trash = page
        .getByRole("button", { name: /を削除$/ })
        .element()
        .getBoundingClientRect();
      expect(form.top - column.top).toBeCloseTo(space, 0);
      expect(card.left - column.left).toBeCloseTo(space, 0);
      expect(column.right - card.right).toBeCloseTo(space, 0);
      expect(card.top - form.bottom).toBeCloseTo(space, 0);
      // 枠の線(1px)と内側の余白の分だけ内側
      expect(form.right - add.right).toBeCloseTo(1 + inner, 0);
      expect(card.right - trash.right).toBeCloseTo(1 + inner, 0);
      expect(trash.top - card.top).toBeCloseTo(1 + inner, 0);
      await userEvent.click(memoCards);
      const created = page.getByText(/^作成/);
      await expect.element(created).toBeVisible();
      // 文字の右の端で測る(段落は、行の残りいっぱいに広がるため)
      const time = created.element().querySelector("time")!.getBoundingClientRect();
      expect(card.right - time.right).toBeCloseTo(1 + inner + beside, 0);
    },
  );

  describe("サインアウトを待つ間にメニューが閉じられ、できなかったら、メニューを開き直す", () => {
    // 設定のメニュー(歯車の吹き出しも popover のため、名前で探す)
    const menu = () => document.querySelector<HTMLElement>('[popover][aria-label="設定"]')!;

    // メニューを開いてサインアウトを進め、終わるのを待たせる。終わらせる関数を返す
    async function startSignOut(): Promise<(result: SignOutResult) => void> {
      const { promise, resolve } = Promise.withResolvers<SignOutResult>();
      vi.mocked(signOut).mockReturnValueOnce(promise);
      await render(App);
      await settingsButton.click();
      await signOutButton.click();
      await page
        .getByRole("dialog", { name: /^サインアウトします/ })
        .getByRole("button", { name: "サインアウト" })
        .click();
      await expect.element(signOutButton).toHaveFocus();
      return resolve;
    }

    it("Esc で閉じて歯車に戻っていたら、サインアウトを選ぶ。Tab で外へ移ると、また閉じる", async () => {
      const finish = await startSignOut();
      await userEvent.keyboard("{Escape}");
      expect(menu().matches(":popover-open")).toBe(false);
      await expect.element(settingsButton).toHaveFocus();

      finish({ kind: "failed" });
      await expect.element(page.getByText(/^サインアウトできませんでした/)).toBeVisible();
      expect(menu().matches(":popover-open")).toBe(true);
      await expect.element(signOutButton).toHaveFocus();
      await userEvent.tab();
      expect(menu().matches(":popover-open")).toBe(false);
    });

    it("Tab でメニューの外へ移っていたら、選択はそのまま。次に Tab でほかへ移ったら閉じる(開いたまま中身を覆わないように)", async () => {
      const finish = await startSignOut();
      await userEvent.tab();
      expect(menu().matches(":popover-open")).toBe(false);
      const moved = document.activeElement;
      expect(moved).not.toBe(document.body);

      finish({ kind: "failed" });
      await expect.element(page.getByText(/^サインアウトできませんでした/)).toBeVisible();
      expect(menu().matches(":popover-open")).toBe(true);
      expect(document.activeElement).toBe(moved);
      await userEvent.tab();
      expect(menu().matches(":popover-open")).toBe(false);
    });

    it("ほかへ移って書いていたら、選択はそのまま(奪わない)", async () => {
      const finish = await startSignOut();
      await memoInput.click();
      expect(menu().matches(":popover-open")).toBe(false);

      finish({ kind: "failed" });
      await expect.element(page.getByText(/^サインアウトできませんでした/)).toBeVisible();
      expect(menu().matches(":popover-open")).toBe(true);
      await expect.element(memoInput).toHaveFocus();
    });
  });
});

describe("画面の下に重ねて出す知らせ(同期の知らせ・入力中のメモが消えた知らせ・画像を添付できなかった知らせ・外した画像とゴミ箱の取り消し)", () => {
  it("出し入れしても、書く欄は動かない(押そうとした所がずれないように)", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    await render(App);
    const top = () => memoInput.element().getBoundingClientRect().top;
    const before = top();
    noticesAreDue();
    await expect.element(undoButton).toBeVisible();
    expect(top()).toBe(before);
  });

  it("出ている間、一番下まで動かせば、最後のカードは知らせに隠れない", async () => {
    fakeMemos.list = Array.from({ length: 10 }, (_, i) => memo(`m${i}`, `メモ${i}`));
    noticesAreDue();
    await render(App);
    await expect.element(undoButton).toBeVisible();
    const last = () => memoCards.last().element().closest("article")!.getBoundingClientRect();
    const notices = () => syncNotice.element().closest('[role="status"]')!.getBoundingClientRect();
    // 余白は、知らせを描いた後に足すため、足し終わるまで、一番下まで動かし直して確かめる
    await expect
      .poll(() => {
        scrollToBottom();
        return last().bottom <= notices().top;
      })
      .toBe(true);
  });

  it("知らせのために空けた高さを、ページの下で隠れる高さにする(選んだ所を、知らせの裏に止めないように)", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    noticesAreDue();
    await render(App);
    await expect.element(undoButton).toBeVisible();
    const content = memoInput.element().closest("main")!.firstElementChild as HTMLElement;
    await expect
      .poll(() => getComputedStyle(document.documentElement).scrollPaddingBottom)
      .toBe(getComputedStyle(content).paddingBottom);
    expect(parseFloat(getComputedStyle(content).paddingBottom)).toBeGreaterThan(0);
  });

  it("狭い画面でサイドバーを引き出している間も、知らせは止めない(読み上げられるように)。引き出したサイドバーは、知らせより手前に出す", async () => {
    await setViewport(NARROW);
    noticesAreDue();
    await render(App);
    await menuButton.click();
    const sidebar = page.getByRole("navigation", { name: "メニュー" });
    await expect.element(sidebar).toBeVisible();
    expect(isInert(memoInput.element())).toBe(true);
    expect(isInert(syncNotice.element())).toBe(false);
    await animationsDone(sidebar.element());
    const notice = noticeBox(syncNotice.element()).getBoundingClientRect();
    expect(notice.left).toBeLessThan(sidebar.element().getBoundingClientRect().right);
    // 知らせとサイドバーが重なる所で、手前にあるもの
    const front = document.elementFromPoint(notice.left + 8, (notice.top + notice.bottom) / 2);
    expect(sidebar.element().contains(front)).toBe(true);
  });

  describe("狭い画面でサイドバーを引き出している間は、知らせのボタンを Tab で選べなくする(裏に隠れるため)。止めはしない(読み上げの囲みの中身を変えないように)", () => {
    // Tab で一回りする間に選んだもの
    async function tabbed(): Promise<Element[]> {
      const visited: Element[] = [];
      for (let i = 0; i < 20; i++) {
        await userEvent.tab();
        if (document.activeElement) visited.push(document.activeElement);
      }
      return visited;
    }

    async function tabbedWhileDrawerOpen(): Promise<Element[]> {
      await menuButton.click();
      await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
      return tabbed();
    }

    it("「元に戻す」", async () => {
      await setViewport(NARROW);
      noticesAreDue();
      fakeMemos.removedImages = { memoId: "a", ids: ["i1"] };
      await render(App);
      await expect.element(undoButton.nth(1)).toBeVisible();
      const visited = await tabbedWhileDrawerOpen();
      const buttons = undoButton.all().map((button) => button.element());
      expect(buttons).toHaveLength(2);
      for (const button of buttons) {
        expect(visited).not.toContain(button);
        expect(isInert(button)).toBe(false);
      }
      const text = page.getByText("ゴミ箱に移動しました。");
      expect(isInert(text.element())).toBe(false);
      expect(text.element().closest('[role="status"]')).not.toBeNull();
    });

    it("入力中のメモが消えた知らせの「閉じる」", async () => {
      await setViewport(NARROW);
      fakeMemos.list = [memo("a", "メモA")];
      await render(App);
      await memoCards.click();
      fakeMemos.list = [];
      const close = page.getByRole("button", { name: "閉じる" });
      await expect.element(close).toBeVisible();
      const visited = await tabbedWhileDrawerOpen();
      expect(visited).not.toContain(close.element());
      expect(isInert(close.element())).toBe(false);
    });

    it("画像を添付できなかった知らせの「閉じる」", async () => {
      await setViewport(NARROW);
      await render(App);
      tellNotAttached("a", "「旅行」")("理由。");
      const close = page.getByRole("button", { name: "閉じる" });
      await expect.element(close).toBeVisible();
      const visited = await tabbedWhileDrawerOpen();
      expect(visited).not.toContain(close.element());
      expect(isInert(close.element())).toBe(false);
    });

    it("同期の知らせの「更新する」", async () => {
      await setViewport(NARROW);
      fakeSyncStatus.outdated = true;
      await render(App);
      const update = page.getByRole("button", { name: "更新する" });
      await expect.element(update).toBeVisible();
      const visited = await tabbedWhileDrawerOpen();
      expect(visited).not.toContain(update.element());
      expect(isInert(update.element())).toBe(false);
      const text = page.getByText(/^新しいバージョン/);
      expect(isInert(text.element())).toBe(false);
      expect(text.element().closest('[role="alert"]')).not.toBeNull();
    });

    it("閉じたら、また選べる", async () => {
      await setViewport(NARROW);
      noticesAreDue();
      await render(App);
      expect(await tabbedWhileDrawerOpen()).not.toContain(undoButton.element());
      await menuButton.click();
      await expect.element(menuButton).toHaveFocus();
      expect(await tabbed()).toContain(undoButton.element());
    });

    it("引き出したサイドバーのカテゴリのボタンを選んでいて、画面が古くなったら、裏に隠れた「更新する」ではなく、今の画面の項目を選ぶ", async () => {
      await setViewport(NARROW);
      fakeCategories.list = [category("c1", "買い物")];
      await render(App);
      await menuButton.click();
      const current = page.getByRole("link", { name: "全てのメモ" });
      await expect.element(current).toHaveFocus();
      const rename = page.getByRole("button", { name: "「買い物」の名前を変更" });
      (rename.element() as HTMLButtonElement).focus();
      await expect.element(rename).toHaveFocus();
      fakeSyncStatus.outdated = true;
      await expect.element(page.getByRole("button", { name: "更新する" })).toBeInTheDocument();
      await quietPeriod();
      await expect.element(current).toHaveFocus();
    });
  });

  // 横の真ん中の位置
  function centerX(element: Element) {
    const { left, right } = element.getBoundingClientRect();
    return (left + right) / 2;
  }

  // 短い知らせと、幅の上限まで広がる長い知らせの両方で確かめる
  describe.each([
    ["狭い画面", NARROW, true],
    ["サイドバーを開いた、一番狭い広い画面", NARROWEST_WIDE, true],
    ["サイドバーを開いた広い画面", WIDE, true],
    ["サイドバーを閉じた広い画面", WIDE, false],
  ] as const)("%s", (_, size, sidebarOpen) => {
    it.each([
      ["短い", { justTrashed: "x", outdated: false }, page.getByText("ゴミ箱に移動しました。")],
      ["長い", { justTrashed: null, outdated: true }, page.getByText(/^新しいバージョン/)],
    ] as const)(
      "%s知らせを、カードと真ん中をそろえて出し、サイドバーに掛けない",
      async (_, { justTrashed, outdated }, text) => {
        await setViewport(size);
        saveSidebarOpen(sidebarOpen);
        Object.assign(fakeMemos, { list: [memo("a", "メモA")], justTrashed });
        fakeSyncStatus.outdated = outdated;
        await render(App);
        await expect.element(text).toBeVisible();
        await animationsDone(document.body);
        const notice = noticeBox(text.element());
        expect(centerX(notice)).toBeCloseTo(centerX(page.getByRole("article").element()));
        const sidebar = page.getByRole("navigation", { name: "メニュー", includeHidden: true });
        expect(
          overlaps(notice.getBoundingClientRect(), sidebar.element().getBoundingClientRect()),
        ).toBe(false);
      },
    );
  });

  it.each([
    ["閉じる", true],
    ["開く", false],
  ])("広い画面でサイドバーを%s途中も、知らせはカードの真ん中からずれない", async (_, open) => {
    await setViewport(WIDE);
    saveSidebarOpen(open);
    fakeMemos.list = [memo("a", "メモA")];
    noticesAreDue();
    await render(App);
    await expect.element(undoButton).toBeVisible();
    await animationsDone(document.body);
    const card = page.getByRole("article").element();
    const before = centerX(card);
    await normalSpeedAnimations();
    // Playwright のクリックは、遅いと、動き(0.3秒)が終わってから返るため使わない
    (menuButton.element() as HTMLElement).click();
    await tick();
    const slides = document.getAnimations();
    for (const slide of slides) {
      slide.pause();
      slide.currentTime = 100;
    }
    const midway = centerX(card);
    expect(midway).not.toBeCloseTo(before);
    expect(centerX(noticeBox(undoButton.element()))).toBeCloseTo(midway);
    for (const slide of slides) slide.finish();
    expect(centerX(card)).not.toBeCloseTo(midway);
    expect(centerX(noticeBox(undoButton.element()))).toBeCloseTo(centerX(card));
  });

  // 一覧の列の端からカードの端までの余白
  function gutter(card: Element) {
    const column = page.getByRole("main").element();
    return card.getBoundingClientRect().left - column.getBoundingClientRect().left;
  }

  // 長い知らせ(文言に合わせると、カードより広くなる)で確かめる
  it.each([
    ["狭い画面", NARROW],
    ["サイドバーでカードが狭くなる広い画面", NARROWEST_WIDE],
    ["広い画面", WIDE],
  ] as const)(
    "%sでも、知らせはカードより左右とも列の余白の分以上狭くする(端がそろって、カードの1枚に見えないように)",
    async (_, size) => {
      await setViewport(size);
      fakeMemos.list = [memo("a", "メモA")];
      fakeSyncStatus.outdated = true;
      await render(App);
      const notice = page.getByText(/^新しいバージョン/);
      await expect.element(notice).toBeVisible();
      // 出るときの動き(少し縮めた大きさから広げる)に左右されないよう、描いた大きさではなく元の幅で比べる
      const card = memoCards.element().closest("article")!;
      expect(noticeBox(notice.element()).offsetWidth).toBeLessThanOrEqual(
        card.offsetWidth - 2 * gutter(card),
      );
    },
  );

  it("短い知らせは、文言に合わせて狭くする(決まった幅にすると、中の空いた広い枠になるため)", async () => {
    await setViewport(WIDE);
    fakeMemos.list = [memo("a", "メモA")];
    fakeMemos.justTrashed = "x";
    await render(App);
    await expect.element(undoButton).toBeVisible();
    const card = memoCards.element().closest("article")!;
    expect(noticeBox(undoButton.element()).offsetWidth).toBeLessThan(
      card.offsetWidth - 2 * gutter(card),
    );
  });

  it("カードの「リンクを開く」の吹き出しは、狭い画面でも知らせの裏に隠れる(知らせより手前に出ない)", async () => {
    await setViewport({ width: 320, height: 640 });
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    fakeMemos.list = Array.from({ length: 10 }, (_, i) =>
      memo(`m${i}`, i === 9 ? "見て https://example.com" : `メモ${i}`),
    );
    await render(App);
    await expect.element(syncNotice).toBeVisible();
    const alert = noticeBox(syncNotice.element());
    const last = memoCards.last().element() as HTMLTextAreaElement;
    last.focus();
    last.setSelectionRange(8, 8);
    const bubble = page.getByRole("link", { name: /^リンクを開く/ });
    await expect.element(bubble).toBeVisible();
    // 吹き出しが、知らせの真ん中の高さに来るまで動かす
    const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
    const box = () => bubble.element().getBoundingClientRect();
    window.scrollBy(0, middle(box()) - middle(alert.getBoundingClientRect()));
    const x = Math.max(box().left, alert.getBoundingClientRect().left) + 4;
    expect(x).toBeLessThan(box().right);
    expect(alert.contains(document.elementFromPoint(x, middle(box())))).toBe(true);
  });
});

// カードの本文を空にし、書き直す前にする
async function emptyCard() {
  fakeMemos.list = [memo("a", "メモA")];
  storeTypedBody();
  await render(App);
  await userEvent.fill(memoCards, "");
}

it("カードを空にし、カードのボタンを選んでいるときに、カードの空いた所を押しても、メモを消さず、本文を選ぶ", async () => {
  await emptyCard();
  const card = page.getByRole("article");
  (card.getByRole("button", { name: "画像を添付" }).element() as HTMLElement).focus();
  const { width, height } = card.element().getBoundingClientRect();
  await card.click({ position: { x: width / 2, y: height - 4 } });
  await expect.element(memoCards).toHaveFocus();
  await queuedDone();
  expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
});

describe("画面が古いとき", () => {
  // 取り消しと更新ボタンは、Notices のテストで確かめている
  it("書く欄・カードを操作できなくする", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    fakeSyncStatus.outdated = true;
    await render(App);
    await expect.element(memoInput).toBeVisible();
    expect(isInert(memoInput.element())).toBe(true);
    expect(isInert(memoCards.element())).toBe(true);
  });

  it("書く欄を選んでいたら、更新するよう伝える知らせを選ぶ(書く欄を止めると、選択がページの頭に落ちるため)", async () => {
    await render(App);
    (memoInput.element() as HTMLTextAreaElement).focus();
    fakeSyncStatus.outdated = true;
    await expect.element(outdatedNotice).toHaveFocus();
  });

  it("カードを空にして書き直そうとしている間に古くなっても、メモを消さない(離れたのは、利用者ではないため)", async () => {
    await emptyCard();
    fakeSyncStatus.outdated = true;
    await expect.element(outdatedNotice).toHaveFocus();
    await queuedDone();
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
  });

  it("ゴミ箱の画面でも、カード(戻す・完全に消す)を操作できなくする", async () => {
    fakeMemos.trashed = [memo("t", "ゴミのメモ", { trashedAt: Date.now() })];
    fakeRoute.current = TRASH;
    fakeSyncStatus.outdated = true;
    await render(App);
    const purge = page.getByRole("button", { name: /^「.*」を完全削除$/ });
    await expect.element(purge).toBeInTheDocument();
    expect(isInert(purge.element())).toBe(true);
  });

  it("ゴミ箱で完全に消すか確かめている間に古くなったら、確かめの画面を閉じ、更新するよう伝える知らせを選ぶ", async () => {
    fakeMemos.trashed = [memo("t", "ゴミのメモ", { trashedAt: Date.now() })];
    fakeRoute.current = TRASH;
    await render(App);
    await page.getByRole("button", { name: /^「.*」を完全削除$/ }).click();
    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    fakeSyncStatus.outdated = true;
    await expect.element(outdatedNotice).toHaveFocus();
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("狭い画面で引き出したサイドバーから、カテゴリを消すか確かめている間に古くなったら、確かめの画面を閉じ、今の画面の項目を選ぶ", async () => {
    await setViewport(NARROW);
    fakeCategories.list = [category("c1", "買い物")];
    await render(App);
    await menuButton.click();
    await page.getByRole("button", { name: "「買い物」を削除" }).click();
    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    fakeSyncStatus.outdated = true;
    await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
    await expect.element(dialog).not.toBeInTheDocument();
  });

  describe("カテゴリを足す欄を Esc でやめたら(「カテゴリを追加」は止めていて選べないため)", () => {
    const addCategory = page.getByRole("button", { name: "カテゴリを追加" });
    const nameInput = page.getByRole("textbox", { name: "カテゴリの名前" });

    it("更新するよう伝える知らせを選ぶ", async () => {
      await setViewport(WIDE);
      await render(App);
      await addCategory.click();
      await expect.element(nameInput).toHaveFocus();
      fakeSyncStatus.outdated = true;
      await userEvent.keyboard("{Escape}");
      await expect.element(outdatedNotice).toHaveFocus();
    });

    it("狭い画面で引き出したサイドバーからなら、今の画面の項目を選ぶ(知らせも後ろで止まっているため)", async () => {
      await setViewport(NARROW);
      await render(App);
      await menuButton.click();
      await addCategory.click();
      await expect.element(nameInput).toHaveFocus();
      fakeSyncStatus.outdated = true;
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
    });
  });

  it("古くなければ、操作できる", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    await render(App);
    await expect.element(memoInput).toBeVisible();
    expect(isInert(memoInput.element())).toBe(false);
    expect(isInert(memoCards.element())).toBe(false);
  });
});

it("サインインが要るかが変わったら、画面を切り替える", async () => {
  fakeMemos.list = [memo("a", "メモA")];
  await render(App);
  await expect.element(memoInput).toBeInTheDocument();
  fakeSession.signInRequired = true;
  await expect.element(signInForm).toBeInTheDocument();
  await expect.element(memoInput).not.toBeInTheDocument();
  fakeSession.signInRequired = false;
  await expect.element(memoInput).toBeInTheDocument();
  await expect.element(memoCards).toHaveValue("メモA");
  await expect.element(signInForm).not.toBeInTheDocument();
});

describe("使っている途中に、サインインが要るようになったとき(401)", () => {
  const thumbnails = page.getByRole("list", { name: "添付する画像" }).getByRole("img");

  it("いつもの画面は消さずに隠し、操作できなくする(選べず、読み上げられない)", async () => {
    await render(App);
    const input = memoInput.element();
    fakeSession.signInRequired = true;
    await expect.element(signInForm).toBeVisible();
    expect(input.isConnected).toBe(true);
    expect(input.checkVisibility()).toBe(false);
    expect(isInert(input)).toBe(true);
  });

  it("サインインし直したら、書きかけの本文と、縮めている途中だった画像を、そのまま出す", async () => {
    await render(App);
    await memoInput.fill("書きかけ");
    await userEvent.upload(page.getByLabelText("添付する画像のファイル"), [await png("a.png")]);
    fakeSession.signInRequired = true;
    await expect.element(signInForm).toBeVisible();
    fakeSession.signInRequired = false;
    await expect.element(memoInput).toHaveValue("書きかけ");
    await expect.poll(() => thumbnails.all().length, REAL_RESIZE_WAIT).toBe(1);
    expect(isInert(memoInput.element())).toBe(false);
  });

  it("サインイン画面を出している間は、タブの題をアプリ名だけにし、サインインし直したら戻す", async () => {
    await render(App);
    await expect.poll(() => document.title).toBe(`全てのメモ - ${APP_NAME}`);
    fakeSession.signInRequired = true;
    await expect.poll(() => document.title).toBe(APP_NAME);
    fakeSession.signInRequired = false;
    await expect.poll(() => document.title).toBe(`全てのメモ - ${APP_NAME}`);
  });

  it("サインインし直したら、前に選んでいた所に戻す", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    await render(App);
    await memoCards.click();
    fakeSession.signInRequired = true;
    await expect.element(signInForm).toBeVisible();
    fakeSession.signInRequired = false;
    await expect.element(memoCards).toHaveFocus();
  });

  it("カードを空にして書き直そうとしている間なら、メモを消さず、サインインし直したら前の本文にも戻せる。書かずに離れたら消す", async () => {
    await emptyCard();
    fakeSession.signInRequired = true;
    await expect.element(interruption).toHaveFocus();
    fakeSession.signInRequired = false;
    await expect.element(memoCards).toHaveFocus();
    await queuedDone();
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
    await page.getByRole("article").getByRole("button", { name: "取り消し" }).click();
    await expect.element(memoCards).toHaveValue("メモA");
    await userEvent.fill(memoCards, "");
    await memoInput.click();
    await expect.poll(() => fakeMemos.deleteForever.mock.calls).toEqual([["a"]]);
  });

  it("大きく見る画面を開いていたら閉じ、サインイン画面を使えるようにする", async () => {
    fakeMemos.list = [memo("a", "メモA", { images: [memoImage("i")] })];
    await render(App);
    await page
      .getByRole("button", { name: /拡大表示$/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    await expect.element(dialog).toBeVisible();
    fakeSession.signInRequired = true;
    await expect.element(signInForm).toBeVisible();
    expect(isInert(signInForm.element())).toBe(false);
    await userEvent.fill(signInForm, "パスフレーズです");
    await expect.element(signInForm).toHaveValue("パスフレーズです");
    await expect.poll(() => viewer.current).toBeNull();
  });
});

describe("サインイン画面との切り替えで、選んでいる場所", () => {
  it.each([
    ["書く欄", () => memoInput, false],
    ["カード", () => memoCards, false],
    ["スマホで書く欄", () => memoInput, true],
  ])(
    "%sを使っている途中にサインインが要るようになったら、そう伝える文を選ぶ(選んでいた所は画面ごと消えるため。打ち続けたキーが入らないよう、パスフレーズの欄は選ばない)",
    async (_, target, touch) => {
      if (touch) fakeTouchPointer();
      fakeMemos.list = [memo("a", "メモA")];
      await render(App);
      await target().click();
      fakeSession.signInRequired = true;
      await expect.element(interruption).toHaveFocus();
    },
  );

  it("このタブでサインアウトし、読み込み直すまでの間は、サインインが切れたとは伝えない", async () => {
    await render(App);
    Object.assign(fakeSession, { signedOutHere: true, signInRequired: true });
    await expect.element(signInForm).toHaveFocus();
    await expect.element(interruption).not.toBeInTheDocument();
  });

  it("開いたときのサインイン画面では、パスフレーズの欄を選ぶ(PC)", async () => {
    fakeSession.signInRequired = true;
    await render(App);
    await expect.element(signInForm).toHaveFocus();
  });

  it("サインインしたら、今の画面の見出しを選ぶ(押したボタンは画面ごと消えるため。書く欄のない画面でも)", async () => {
    fakeRoute.current = TRASH;
    fakeSession.signInRequired = true;
    fakeSession.signIn.mockImplementationOnce(async () => {
      fakeSession.signInRequired = false;
      return { kind: "ok" };
    });
    await render(App);
    await userEvent.fill(signInForm, "パスフレーズです");
    await page.getByRole("button", { name: "サインイン" }).click();
    await expect.element(page.getByRole("heading", { level: 1, name: "ゴミ箱" })).toHaveFocus();
  });

  it("サインインした後、書く欄が選ばれていれば(PC)、そのままにする", async () => {
    fakeSession.signInRequired = true;
    await render(App);
    fakeSession.signInRequired = false;
    await expect.element(memoInput).toHaveFocus();
  });

  // ここで打っている途中のパスフレーズの続きが、メモに入ったり、ボタンを押したりしないように
  describe("ほかのタブでサインインして戻ったとき", () => {
    const allMemos = page.getByRole("heading", { level: 1, name: "全てのメモ" });

    // サインインが要るようにし、パスフレーズを打っている途中で、ほかのタブでサインインする
    async function signInElsewhereWhileTyping() {
      fakeSession.signInRequired = true;
      await signInForm.click();
      await userEvent.keyboard("pass");
      Object.assign(fakeSession, { signedInByOtherTab: true, signInRequired: false });
    }

    it.each([
      ["本文", () => memoCards],
      ["ボタン", () => page.getByRole("button", { name: "「メモA」を削除" })],
    ])("カードの%sを選んでいたなら、そのカードの行を選ぶ", async (_, before) => {
      fakeMemos.list = [memo("a", "メモA")];
      await render(App);
      await memoCards.click();
      (before().element() as HTMLElement).focus();
      await signInElsewhereWhileTyping();
      await expect.poll(() => document.activeElement).toBe(memoCards.element().closest("li"));
    });

    describe("カードを空にして書き直そうとしている間だったなら", () => {
      async function backToEmptiedCard() {
        await emptyCard();
        await signInElsewhereWhileTyping();
        await expect.poll(() => document.activeElement).toBe(memoCards.element().closest("li"));
        await queuedDone();
      }

      it("メモを消さず、前の本文に戻せる", async () => {
        await backToEmptiedCard();
        expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
        await page.getByRole("article").getByRole("button", { name: "取り消し" }).click();
        await expect.element(memoCards).toHaveValue("メモA");
      });

      it.each([
        ["カードの外を選んだら", () => memoInput],
        [
          "「完了」を押したら",
          () => page.getByRole("article").getByRole("button", { name: "完了" }),
        ],
      ])("書かずに%s、消す", async (_, next) => {
        await backToEmptiedCard();
        await next().click();
        await expect.poll(() => fakeMemos.deleteForever.mock.calls).toEqual([["a"]]);
      });
    });

    it("書く欄を選んでいたなら、書く欄ではなく、今の画面の見出しを選ぶ", async () => {
      await render(App);
      await memoInput.click();
      await signInElsewhereWhileTyping();
      await expect.element(allMemos).toHaveFocus();
    });

    it("開いたときからサインイン画面だったなら、初めて出す書く欄は選ばず(PC)、今の画面の見出しを選ぶ", async () => {
      fakeSession.signInRequired = true;
      await render(App);
      await signInElsewhereWhileTyping();
      await expect.element(allMemos).toHaveFocus();
    });
  });
});

describe("画面を移ったときの、選んでいる場所", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  });

  it("開いたときは、書く欄の入力欄を選ぶ(PC)", async () => {
    await render(App);
    await expect.element(memoInput).toHaveFocus();
  });

  describe.each([
    ["ゴミ箱から全てのメモ", TRASH, "全てのメモ"],
    ["カテゴリからほかのカテゴリ", categoryRoute("c1"), "仕事"],
  ])("サイドバーのリンクで%sに移ったとき(PC)", (_, from, to) => {
    const link = page.getByRole("link", { name: to });

    beforeEach(async () => {
      await setViewport(WIDE);
      fakeRoute.go.mockImplementation((route) => (fakeRoute.current = route));
      fakeRoute.current = from;
      await render(App);
    });

    it("マウスで押したら、書く欄の入力欄を選ぶ(すぐ書けるように)", async () => {
      await link.click();
      await expect.element(memoInput).toHaveFocus();
    });

    it("キーで押したら、書く欄の入力欄は選ばず、押したリンクのまま", async () => {
      (link.element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(memoInput).toBeInTheDocument();
      await expect.element(link).toHaveFocus();
    });
  });

  it("今の画面のカテゴリを消したら、全てのメモに移っても、隣のカテゴリの行を選ぶ(書く欄に取られない)", async () => {
    await setViewport(WIDE);
    fakeCategories.remove.mockImplementation((id: string) => {
      fakeCategories.list = fakeCategories.list.filter((item) => item.id !== id);
    });
    fakeRoute.replace.mockImplementation((to) => (fakeRoute.current = to));
    fakeRoute.current = categoryRoute("c1");
    await render(App);
    await userEvent.click(page.getByRole("button", { name: "「買い物」を削除" }), { force: true });
    await page
      .getByRole("dialog", { name: /を削除します/ })
      .getByRole("button", { name: "削除" })
      .click();
    await expect.element(page.getByRole("link", { name: "仕事" })).toHaveFocus();
    expect(fakeRoute.current).toEqual(ALL);
  });

  it("マウスで書いている間に、見ているカテゴリをほかで消されたら、全てのメモに移り、見出しを選ぶ(書く欄に取られない)", async () => {
    fakeRoute.replace.mockImplementation((to) => (fakeRoute.current = to));
    fakeRoute.current = categoryRoute("c1");
    await render(App);
    await memoInput.click();
    fakeCategories.list = [category("c2", "仕事")];
    await expect.element(page.getByRole("heading", { level: 1, name: "全てのメモ" })).toHaveFocus();
  });

  it("戻る・進むで画面が替わり、選んでいたカードが消えたら、今の画面の見出しを選ぶ", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    await render(App);
    await memoCards.click();
    fakeRoute.current = TRASH;
    await expect.element(page.getByRole("heading", { level: 1, name: "ゴミ箱" })).toHaveFocus();
  });

  it("戻る・進むで画面が替わり、選んでいた空のカードが消えたら、そのメモを消す(離れたときと同じく)", async () => {
    fakeMemos.list = [memo("a", " ")];
    // 本物と同じく、一覧からも外す(カードが消える最中に一覧を変えても、エラーにならないことも確かめる)
    fakeMemos.deleteForever.mockImplementation((id: string) => {
      fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
    });
    await render(App);
    await memoCards.click();
    fakeRoute.current = TRASH;
    await expect.element(page.getByRole("heading", { level: 1, name: "ゴミ箱" })).toHaveFocus();
    expect(fakeMemos.deleteForever).toHaveBeenCalledExactlyOnceWith("a");
  });

  describe("移った先のカテゴリが、遅れて届いたとき(PC)", () => {
    const title = page.getByRole("heading", { level: 1, includeHidden: true });

    // マウスで書く欄を選んでから移り、届く前に見出しが選ばれるのを待つ
    beforeEach(async () => {
      fakeCategories.received = false;
      await render(App);
      await memoInput.click();
      fakeRoute.current = categoryRoute("c9");
      await expect.element(title).toHaveFocus();
    });
    const arrive = () => (fakeCategories.list = [category("c9", "旅行")]);

    it("見出しを選んだままなら、書く欄の入力欄を選ぶ(すぐ書けるように)", async () => {
      arrive();
      await expect.element(memoInput).toHaveFocus();
    });

    it("何もない所を押していても、書く欄の入力欄を選ぶ", async () => {
      await userEvent.click(document.body);
      expect(document.activeElement).toBe(document.body);
      arrive();
      await expect.element(memoInput).toHaveFocus();
    });

    it("ボタンを選んでいたら、そのまま(押そうとしたキーが、書く欄に入らないように)", async () => {
      await settingsButton.click();
      arrive();
      await expect.element(memoInput).toBeInTheDocument();
      await quietPeriod();
      await expect.element(settingsButton).toHaveFocus();
    });
  });

  describe("戻る・進むで、書く欄のある画面に移ったとき(PC)", () => {
    const trashLink = page.getByRole("link", { name: "ゴミ箱" });

    beforeEach(async () => {
      await setViewport(WIDE);
      fakeRoute.current = TRASH;
      await render(App);
    });

    it("前にマウスを使っていたら、書く欄の入力欄を選ぶ", async () => {
      await trashLink.click();
      fakeRoute.current = ALL;
      await expect.element(memoInput).toHaveFocus();
    });

    it("前にキーを使っていたら、書く欄の入力欄は選ばず、選んでいたリンクのまま", async () => {
      (trashLink.element() as HTMLElement).focus();
      // 戻るのキー(Alt+←)の代わり。本物を押すと、テストを動かしている画面が戻ってしまうため
      await userEvent.keyboard("{Shift}");
      fakeRoute.current = ALL;
      await expect.element(memoInput).toBeInTheDocument();
      await expect.element(trashLink).toHaveFocus();
    });
  });

  it("戻る・進むの前から、選んでいる所がなかった(ページの頭)なら、見出しも選ばない", async () => {
    await render(App);
    (document.activeElement as HTMLElement).blur();
    fakeRoute.current = TRASH;
    await expect.element(emptyTrash).toBeVisible();
    await quietPeriod();
    expect(document.activeElement).toBe(document.body);
  });

  it("画面を移った後に、何も選ばずにサインインし直したら、今の画面の見出しを選ぶ(書く欄は作り直さないため)", async () => {
    fakeRoute.current = TRASH;
    await render(App);
    // キーで移る(マウスで移ると、移ったときに選ぶため)
    await userEvent.keyboard("{Shift}");
    fakeRoute.current = ALL;
    await expect.element(memoInput).toBeInTheDocument();
    await expect.element(memoInput).not.toHaveFocus();
    fakeSession.signInRequired = true;
    await expect.element(signInForm).toBeInTheDocument();
    fakeSession.signInRequired = false;
    await expect.element(page.getByRole("heading", { level: 1, name: "全てのメモ" })).toHaveFocus();
  });
});

// 空のときの文言は、どの画面でも、前のもの(書く欄)の下に残った画面の高さの、上下の真ん中あたりに出す
// (画面ごとの部品が、文言を別の枠で囲むと、真ん中に来なくなるため、3つの画面とも確かめる)
it.each([
  ["全てのメモ", () => ALL, "メモはまだありません。上の欄から追加すると、ここに並びます。"],
  [
    "カテゴリ",
    () => categoryRoute("c1"),
    "このカテゴリにメモはありません。上の欄から追加すると、ここに入ります。",
  ],
  ["ゴミ箱", () => TRASH, "ゴミ箱は空です。"],
])(
  "%sの画面で空のとき、伝える文言を、残った高さの上下の真ん中あたりに出す",
  async (_, routeOf, text) => {
    fakeCategories.list = [category("c1", "買い物")];
    fakeRoute.current = routeOf();
    await render(App);
    const message = page.getByText(text);
    await expect.element(message).toBeVisible();
    const box = message.element().getBoundingClientRect();
    const previous = message.element().previousElementSibling ?? page.getByRole("banner").element();
    const above = box.top - previous.getBoundingClientRect().bottom;
    const below = window.innerHeight - box.bottom;
    expect(above).toBeGreaterThan(100);
    // 画面の中身の余白・並べる間の分だけ、上下が少し違う
    expect(Math.abs(above - below)).toBeLessThan(40);
  },
);

describe("上の列で、画面の名前とボタンを並べる", () => {
  const title = page.getByRole("heading", { level: 1 });

  // 上の列のボタンと画面の名前の位置。名前は、切れていれば押せる(PageTitle)ため、切れていないことも確かめる
  function places() {
    expect(title.getByRole("button").query()).toBeNull();
    const [menu, sync, settings, name] = [menuButton, syncButton, settingsButton, title].map(
      (item) => item.element().getBoundingClientRect(),
    );
    return { menu, sync, settings, name };
  }

  // 320px: スマホの最も狭い幅。559px: 名前を分ける最も広い幅(ボタンの右に、名前が入るだけ空いている)
  it.each([320, 559])(
    "指で触る端末(スマホ)で、文字の大きさが2倍で幅 %dpx なら、ボタンは1行のまま画面に収まり、名前はそのすぐ下に、切れずに出る",
    async (width) => {
      await setBrowserTextSize(32);
      await setViewport({ width, height: 568 });
      await emulateTouchScreen();
      await render(App);
      await expect.element(title).toHaveTextContent("全てのメモ");
      const { menu, sync, settings, name } = places();
      expect(menu.left).toBeGreaterThanOrEqual(0);
      expect(sync.left).toBeGreaterThan(menu.right);
      expect(settings.left).toBeGreaterThan(sync.right);
      expect(settings.right).toBeLessThanOrEqual(width);
      expect([sync.top, settings.top]).toEqual([menu.top, menu.top]);
      expect(name.top).toBe(menu.bottom);
      expect(document.documentElement.scrollWidth).toBe(width);
    },
  );

  // 名前を分ける境目(文字の大きさの17.5倍)のちょうど。ふつうの文字の大きさでは、スマホの幅より狭い
  it.each([
    [16, 280],
    [32, 560],
  ])(
    "文字が %dpx なら、幅 %dpx から、名前はボタンの横に、切れずに入る",
    async (textSize, width) => {
      await setBrowserTextSize(textSize);
      await setViewport({ width, height: 568 });
      await emulateTouchScreen();
      await render(App);
      await expect.element(title).toHaveTextContent("全てのメモ");
      const { menu, sync, name } = places();
      expect(name.left).toBeGreaterThan(menu.right);
      expect(name.right).toBeLessThan(sync.left);
      expect(name.top).toBeLessThan(menu.bottom);
    },
  );
});

it("文字の大きさが2倍で幅 320px のスマホでも、長い知らせは文言だけをスクロールし、知らせごとはスクロールしない(2重にしないように)", async () => {
  await setBrowserTextSize(32);
  await setViewport({ width: 320, height: 568 });
  await emulateTouchScreen();
  await render(App);
  tellNotAttached("a", "「旅行」")("とても長い理由。".repeat(50));
  const close = page.getByRole("button", { name: "閉じる" });
  await expect.element(close).toBeVisible();
  await animationsDone(document.body);
  const box = noticeBox(close.element());
  const text = box.firstElementChild!;
  expect(text.scrollHeight).toBeGreaterThan(text.clientHeight);
  const area = box.closest("[data-notices]")!;
  expect(area.scrollHeight).toBe(area.clientHeight);
});

describe("メモへ移動(広い画面で、サイドバーを飛ばす)", () => {
  const skip = page.getByRole("link", { name: "メモへ移動" });

  beforeEach(async () => {
    await setViewport(WIDE);
    fakeCategories.list = [category("c1", "買い物")];
  });

  it.each([
    ["全てのメモ", ALL],
    ["カテゴリ", categoryRoute("c1")],
  ])("%sの画面では、書く欄の入力欄を選ぶ", async (_, route) => {
    fakeRoute.current = route;
    fakeMemos.list = [memo("a", "メモA", { categoryId: "c1" })];
    await render(App);
    (skip.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(memoInput).toHaveFocus();
  });

  it("ゴミ箱の画面では、最初の Tab で選べ、押すと最初のカードの本文を選ぶ", async () => {
    fakeRoute.current = TRASH;
    fakeMemos.trashed = [
      memo("b", "メモB", { trashedAt: 2 }),
      memo("c", "メモC", { trashedAt: 1 }),
    ];
    await render(App);
    await userEvent.tab();
    await expect.element(skip).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(memoCards.first()).toHaveFocus();
    await expect.element(memoCards.first()).toHaveValue("メモB");
  });

  it("空のゴミ箱の画面では、空の文言を選ぶ", async () => {
    fakeRoute.current = TRASH;
    await render(App);
    (skip.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    // 文言は文ごとの行に分けているため、文言の段落を見る
    await expect.poll(() => document.activeElement).toBe(emptyTrash.element().closest("p"));
  });
});

describe("メモを追加したときの、選んでいる場所", () => {
  // どこを選ぶかの決まりは、MemoForm のテストで確かめている。ここでは、本物の一覧に出たカードの行を選べるかを見る
  it("スマホでは、追加して一覧に出たカードの行を選ぶ", async () => {
    fakeTouchPointer();
    // 本物と同じく、追加したメモを一覧の頭に足す。一覧がまだない(空の文言を出している)ときでも選べるかを見る
    fakeMemos.add.mockImplementation((body) => {
      const added = memo("new", body);
      fakeMemos.list = [added, ...fakeMemos.list];
      return added;
    });
    await render(App);
    await expect.element(noMemos).toBeVisible();
    await userEvent.fill(memoInput, "本文");
    await page.getByRole("button", { name: "追加" }).click();
    expect(document.activeElement).toBe(document.querySelector('li:has(> [data-memo-id="new"])'));
  });
});

// 離れたときの決まりは MemoCard のテストで確かめている。ここでは、本物の一覧の行を選べるかを見る
describe("カードの「完了」を押したときの、選んでいる場所", () => {
  const rowOf = (id: string) => document.querySelector(`li:has(> [data-memo-id="${id}"])`);

  it("そのカードの行を選ぶ(本文ではないため、スマホのキーボードが閉じる)", async () => {
    fakeMemos.list = [memo("a", "メモA"), memo("b", "メモB")];
    await render(App);
    await memoCards.nth(0).click();
    await page.getByRole("button", { name: "完了" }).click();
    expect(document.activeElement).toBe(rowOf("a"));
  });

  // 「完了」の後は、端末によらず、消えたカードの隣の行を選ぶ。
  // 途中で一度でも入力欄を選ぶと、スマホでは閉じたキーボードがまた出るため、最後に選んだ所だけでなく、途中も見る
  it.each([
    ["マウスが主の端末(PC)", false],
    ["指で触る端末(スマホ)", true],
  ])("%sで、空にしたカードは消し、入力欄を選ばずに、隣のカードの行を選ぶ", async (_, touch) => {
    if (touch) fakeTouchPointer();
    fakeMemos.list = [memo("a", "メモA"), memo("b", "メモB")];
    storeTypedBody();
    // 本物と同じく、消したら一覧から外す
    fakeMemos.deleteForever.mockImplementationOnce((id: string) => {
      fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
    });
    await render(App);
    await userEvent.fill(memoCards.nth(0), "");
    const focused: EventTarget[] = [];
    const onfocusin = (e: FocusEvent) => focused.push(e.target!);
    document.addEventListener("focusin", onfocusin);
    onTestFinished(() => document.removeEventListener("focusin", onfocusin));
    await page.getByRole("button", { name: "完了" }).click();
    await expect.poll(() => document.activeElement).toBe(rowOf("b"));
    expect(focused.filter((target) => target instanceof HTMLTextAreaElement)).toEqual([]);
  });
});

// どの繰り返しを止めるかは、held-enter のテストで確かめている
describe("Enter を押し続けたとき", () => {
  it("メモの「×」で押し続けても、出てきた「元に戻す」は押さない", async () => {
    fakeMemos.list = [memo("a", "メモA"), memo("b", "メモB")];
    // 本物と同じく、ゴミ箱に入れたら一覧から外し、取り消しを出す
    fakeMemos.moveToTrash.mockImplementation((id: string) => {
      fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
      fakeMemos.justTrashed = id;
    });
    await render(App);
    (page.getByRole("button", { name: "「メモA」を削除" }).element() as HTMLElement).focus();
    await holdKey("Enter", 3);
    await expect.element(undoButton).toHaveFocus();
    expect(fakeMemos.undoTrash).not.toHaveBeenCalled();
  });
});

// どの繰り返しを止めるかは、held-escape のテストで確かめている
it("サインアウトの確かめの画面で Esc を押し続けても、確かめだけを閉じ、後ろの設定のメニューは開けておく。押し直せば、閉じる", async () => {
  const confirm = page.getByRole("dialog", { name: /^サインアウトします/ });
  await render(App);
  await settingsButton.click();
  await signOutButton.click();
  await expect.element(confirm).toBeVisible();
  await holdKey("Escape", 5);
  await expect.element(confirm).not.toBeInTheDocument();
  await quietPeriod();
  await expect.element(signOutButton).toBeVisible();
  await holdKey("Escape", 0);
  await expect.element(signOutButton).not.toBeInTheDocument();
});

describe("メモがないとき", () => {
  it("読み終えて空なら、書くとここに並ぶと伝える", async () => {
    await render(App);
    await expect.element(memoInput).toBeInTheDocument();
    await expect.element(noMemos).toBeVisible();
  });
});

describe("送れるのを待っている印(カードの右の縁から、外へはみ出して出す)", () => {
  it("狭い画面でも、画面の中に収まって切れず、上下のカードにも掛からない", async () => {
    // 狭い画面(NARROW)よりさらに狭い、よく使われるスマホの中で狭い幅
    await setViewport({ width: 360, height: 800 });
    fakeSyncStatus.isWaiting = () => true;
    fakeMemos.list = [memo("a", "メモA"), memo("b", "メモB"), memo("c", "メモC")];
    await render(App);
    await expect.element(memoCards.nth(2)).toBeVisible();
    const marks = page.getByRole("img", { name: "未送信" }).elements();
    const [above, , below] = page
      .getByRole("article")
      .elements()
      .map((card) => card.getBoundingClientRect());
    // 丸い札(印の外側)の大きさで比べる
    const badge = marks[1].parentElement!;
    const mark = badge.getBoundingClientRect();
    expect(mark.right).toBeLessThanOrEqual(window.innerWidth);
    // 右の端の所を押すと、印に当たる(親に切られていない)。狭い画面では押しを下に通すため、調べる間だけ印で受ける
    badge.style.pointerEvents = "auto";
    expect(
      badge.contains(document.elementFromPoint(mark.right - 2, mark.top + mark.height / 2)),
    ).toBe(true);
    // 真ん中のカードの印は、上と下のカードに掛からない
    expect(mark.top).toBeGreaterThanOrEqual(above.bottom);
    expect(mark.bottom).toBeLessThanOrEqual(below.top);
  });
});

it("指で触る端末(スマホ)で、一覧の一番上のメモに出た「リンクを開く」の押せる所は、すぐ上の書く欄の「画像を添付」に掛からない", async () => {
  await emulateTouchScreen();
  await setViewport(NARROW);
  fakeMemos.list = [memo("a", "https://example.com")];
  await render(App);
  await memoCards.click();
  (memoCards.element() as HTMLTextAreaElement).setSelectionRange(5, 5);
  const link = page.getByRole("link", { name: /^リンクを開く/ });
  await expect.element(link).toBeVisible();
  // 書く欄のものと、選んだカードのもののうち、先にある書く欄のもの
  const attach = page.getByRole("button", { name: "画像を添付" }).first();
  // 重なりを手前の「リンクを開く」が受けると、「画像を添付」の押せる所は狭く測れるため、見た目の大きさと比べる
  expect(overlaps(pressArea(link.element()), attach.element().getBoundingClientRect())).toBe(false);
});

describe("ゴミ箱", () => {
  it("ゴミ箱が空だと伝え、書く欄・メモの一覧は出さない。知らせと取り消しは出す", async () => {
    fakeRoute.current = TRASH;
    fakeMemos.list = [memo("a", "メモA")];
    noticesAreDue();
    await render(App);
    await expect.element(emptyTrash).toBeVisible();
    await expect.element(memoInput).not.toBeInTheDocument();
    await expect.element(memoCards).not.toBeInTheDocument();
    await expect.element(syncNotice).toBeInTheDocument();
    await expect.element(undoButton).toBeInTheDocument();
  });

  it("ゴミ箱のメモを並べる(全てのメモは出さない)", async () => {
    fakeRoute.current = TRASH;
    fakeMemos.list = [memo("a", "メモA")];
    fakeMemos.trashed = [memo("b", "メモB", { trashedAt: 1 })];
    await render(App);
    await expect.element(memoCards).toHaveValue("メモB");
    await expect.element(emptyTrash).not.toBeInTheDocument();
  });

  it("画面を切り替えたら、中身も切り替える", async () => {
    await render(App);
    await expect.element(memoInput).toBeInTheDocument();
    fakeRoute.current = TRASH;
    await expect.element(emptyTrash).toBeVisible();
    await expect.element(memoInput).not.toBeInTheDocument();
  });

  describe("前に見ていた所のある画面に戻ったとき", () => {
    const place = { id: `m${STEP}`, index: STEP, top: 100 };
    const topOf = (id: string) =>
      document.querySelector(`[data-memo-id="${id}"]`)?.getBoundingClientRect().top;

    beforeEach(async () => {
      fakeRoute.current = TRASH;
      // 並べた後に折りたたむほど長い本文(折りたたむ前に測ると、ずれた所を出す)。どちらの画面にも並ぶ
      fakeCategories.list = [category("c1", "買い物")];
      const body = Array(40).fill("行").join("\n");
      fakeMemos.list = Array.from({ length: STEP * 3 }, (_, i) =>
        memo(`m${i}`, body, { categoryId: "c1" }),
      );
      await render(App);
      // 戻る前の画面での操作は、戻した所を止めない
      await userEvent.click(emptyTrash);
      history.replaceState({ ...history.state, place }, "");
    });

    it("そこから見せる", async () => {
      fakeRoute.current = ALL;
      // 並べ終えてから待ち始める(遅い PC では、並べるだけで expect.poll の上限を過ぎ、スクロールする前に1度見ただけで終わるため)
      await tick();
      await expect.poll(() => topOf(place.id)).toBeCloseTo(place.top, 0);
    });

    it.each([
      ["全てのメモ", ALL],
      ["カテゴリ", categoryRoute("c1")],
    ])(
      "%sの書く欄は選ばない(PC。読み進めるキーが、画面の外の書く欄に入らないように)",
      async (_, to) => {
        fakeRoute.current = to;
        await expect.element(memoInput).toBeInTheDocument();
        await quietPeriod();
        await expect.element(memoInput).not.toHaveFocus();
      },
    );
  });

  it("一覧の途中から移っても、頭から見せる", async () => {
    const many = Array.from({ length: STEP }, (_, i) => memo(`m${i}`, `メモ${i}`));
    fakeMemos.list = many;
    fakeMemos.trashed = many.map(({ id, body }) => memo(`t${id}`, body, { trashedAt: 1 }));
    await render(App);
    await expect.element(memoCards.first()).toBeInTheDocument();
    scrollToBottom();
    fakeRoute.current = TRASH;
    await expect.element(page.getByText(/日経過すると/)).toBeInTheDocument();
    expect(window.scrollY).toBe(0);
  });
});

describe("カテゴリ", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  });

  it("上の列にそのカテゴリの名前を出し、書く欄・メモを出し、ほかのメモは出さない", async () => {
    fakeRoute.current = categoryRoute("c1");
    fakeMemos.list = [memo("a", "買い物のメモ", { categoryId: "c1" }), memo("b", "未分類のメモ")];
    await render(App);
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("買い物");
    await expect.element(memoInput).toBeInTheDocument();
    await expect.element(memoCards).toHaveValue("買い物のメモ");
  });

  it("別のカテゴリに切り替えたら、書きかけの欄を空にする(ほかのカテゴリに持ち越さない)", async () => {
    fakeRoute.current = categoryRoute("c1");
    await render(App);
    await memoInput.fill("書きかけ");
    fakeRoute.current = categoryRoute("c2");
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("仕事");
    await expect.element(memoInput).toHaveValue("");
  });

  it("見ているカテゴリをほかで消されたとき、カテゴリが多くサイドバーに収まらないとき、全てのメモの行を見える所に出す", async () => {
    fakeRoute.replace.mockImplementation((to) => (fakeRoute.current = to));
    await setViewport(WIDE);
    const many = Array.from({ length: 40 }, (_, i) => category(`c${i}`, `カテゴリ${i}`));
    fakeCategories.list = many;
    fakeRoute.current = categoryRoute("c35");
    await render(App);
    const top = (name: string) =>
      page.getByRole("link", { name, exact: true }).element().getBoundingClientRect().top;
    await expect.poll(() => top("カテゴリ35")).toBeLessThan(innerHeight);
    expect(top("全てのメモ")).toBeLessThan(0);
    fakeCategories.list = many.filter(({ id }) => id !== "c35");
    const header = page.getByRole("banner").element();
    await expect
      .poll(() => top("全てのメモ"))
      .toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom);
  });
});

it(`カードを少しずつ描画するのは画面ごと。ほかの画面に移ると、最初の ${STEP} 件に戻る`, async () => {
  fakeCategories.list = [category("c1", "買い物")];
  fakeMemos.list = Array.from({ length: STEP + 10 }, (_, i) =>
    memo(`m${i}`, `メモ${i}`, { categoryId: "c1" }),
  );
  await render(App);
  const count = () => document.querySelectorAll("main li").length;
  await expect.poll(count).toBe(STEP);
  scrollToBottom();
  await expect.poll(count).toBe(STEP + 10);
  // カテゴリの画面へ移ると、そこでまた最初から
  fakeRoute.current = categoryRoute("c1");
  await expect.element(memoInput).toBeInTheDocument();
  await expect.poll(count).toBe(STEP);
  // 全てのメモへ戻っても、最初から
  fakeRoute.current = ALL;
  await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("全てのメモ");
  await expect.poll(count).toBe(STEP);
});

it("文字の間・行の高さを広げても(利用者のスタイル)、書く欄とカードの本文を隠さない(高さを合わせ直す)", async () => {
  fakeMemos.list = [memo("a", "1行目のメモです\n3行目 English words here and more")];
  await render(App);
  await expect.element(memoCards.nth(0)).toBeVisible();
  await memoInput.fill("牛乳、卵、パン、バター、りんご、柿を買う");
  applyTextSpacing();
  const textareas = [memoInput.element(), memoCards.nth(0).element()];
  await expect.poll(() => textareas.map((e) => e.scrollHeight - e.clientHeight)).toEqual([0, 0]);
});

describe("画像の拡大表示", () => {
  afterEach(() => {
    viewer.close();
  });

  it("カードの画像を押すと、大きく見る画面を出し、閉じると一覧に戻る", async () => {
    fakeMemos.list = [memo("a", "メモA", { images: [memoImage("i")] })];
    await render(App);
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    await userEvent.click(page.getByRole("button", { name: /の画像1を拡大表示$/ }));
    await expect.element(dialog.getByRole("img", { name: "画像1" })).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "閉じる" }));
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(memoCards.nth(0)).toHaveValue("メモA");
  });

  // 開くと選択が画面へ移るが、閉じると戻ってくるため、カードから離れたとはみなさない(card-focus.svelte.ts)
  it("選んでいるカードから開いて閉じると、カードは選んだまま。本文が空でも、画像があれば消さない", async () => {
    fakeMemos.list = [memo("a", "", { images: [memoImage("i")] })];
    await render(App);
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    const removeButton = page.getByRole("button", { name: "画像1を削除" });
    await userEvent.click(memoCards.nth(0));
    await expect.element(removeButton).toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: /の画像1を拡大表示$/ }));
    await expect.element(dialog).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "閉じる" }));
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(memoCards.nth(0)).toHaveFocus();
    await expect.element(removeButton).toBeInTheDocument();
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
  });

  // 知らせへ選択が移ると、ふつうはカードから離れたことになり、空のカードは片付ける(card-focus.svelte.ts)
  it("中身が画像だけのメモの画像をキーボードで外すと、「元に戻す」を選び、カードは消さない。押すと、戻した画像を選ぶ", async () => {
    const full = memo("a", "", { images: [memoImage("i")] });
    fakeMemos.list = [full];
    fakeMemos.removeImage.mockImplementation(() => {
      fakeMemos.list = [{ ...full, images: [] }];
      fakeMemos.removedImages = { memoId: "a", ids: ["i"] };
    });
    fakeMemos.undoRemoveImages.mockImplementation(() => {
      fakeMemos.list = [full];
      fakeMemos.removedImages = null;
    });
    await render(App);
    await memoCards.click();
    page.getByRole("button", { name: "画像1を削除" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(undoButton).toHaveFocus();
    await queuedDone();
    expect(fakeMemos.trashEmptied).not.toHaveBeenCalled();
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
    await expect.element(page.getByRole("button", { name: "画像を添付" }).nth(1)).toBeVisible();

    await userEvent.keyboard("{Enter}");
    await expect
      .element(page.getByRole("button", { name: "画像だけのメモの画像1を拡大表示" }))
      .toHaveFocus();
    await expect.element(page.getByRole("button", { name: "画像1を削除" })).toBeVisible();
  });

  it.each([
    ["カードの本文を押し", "", () => memoCards.click(), memoCards],
    [
      "Shift+Tab でカードに戻っ",
      "本文",
      () => userEvent.keyboard("{Shift>}{Tab}{/Shift}"),
      doneButton,
    ],
  ])(
    "キーボードで画像を外して「元に戻す」を選んだ後、%sても、離れたとはみなさない",
    async (_, body, back, chosen) => {
      const full = memo("a", body, { images: [memoImage("i")] });
      fakeMemos.list = [full];
      fakeMemos.removeImage.mockImplementation(() => {
        fakeMemos.list = [{ ...full, images: [] }];
        fakeMemos.removedImages = { memoId: "a", ids: ["i"] };
      });
      await render(App);
      await memoCards.click();
      page.getByRole("button", { name: "画像1を削除" }).element().focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(undoButton).toHaveFocus();
      await back();
      await queuedDone();
      await expect.element(chosen).toHaveFocus();
      await expect.element(doneButton).toBeVisible();
      expect(fakeMemos.trashEmptied).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["マウスで押し", () => undoButton.click()],
    [
      "キーボードで押し",
      async () => {
        undoButton.element().focus();
        await userEvent.keyboard("{Enter}");
      },
    ],
  ])(
    "メモを削除した後に、ほかのメモの画像を外して空にし、削除したメモの「元に戻す」を%sても、そのメモが戻る(空にしたメモから離れるのは、その後)",
    async (_, press) => {
      const deleted = memo("b", "削除したメモ");
      const full = memo("a", "", { images: [memoImage("i")] });
      fakeMemos.list = [full];
      fakeMemos.trashed = [{ ...deleted, trashedAt: 1 }];
      fakeMemos.removeImage.mockImplementation(() => {
        fakeMemos.list = [{ ...full, images: [] }];
      });
      fakeMemos.trashEmptied.mockImplementation(() => {
        fakeMemos.list = fakeMemos.list.filter(({ id }) => id !== "a");
        fakeMemos.trashed = [...fakeMemos.trashed, { ...full, trashedAt: 2 }];
        Object.assign(fakeMemos, { justTrashed: "a", undoTakesFocus: false });
        return true;
      });
      let undone: string | null = null;
      fakeMemos.undoTrash.mockImplementation(() => {
        undone = fakeMemos.justTrashed;
        fakeMemos.list = [deleted, ...fakeMemos.list];
        Object.assign(fakeMemos, { trashed: [], justTrashed: null });
      });
      await render(App);
      fakeMemos.justTrashed = "b";
      await expect.element(undoButton).toBeVisible();
      await memoCards.click();
      await page.getByRole("button", { name: "画像1を削除" }).click();
      await press();
      await expect.poll(() => undone).toBe("b");
      await expect.poll(() => fakeMemos.trashEmptied).toHaveBeenCalledOnce();
      await expect.element(page.getByText("画像だけのメモをゴミ箱に移動しました。")).toBeVisible();
      await expect.element(memoCards).toHaveValue("削除したメモ");
      expect(document.activeElement).not.toBe(document.body);
    },
  );

  // 選んでいる間だけ並べる画像(枠に収まらない分)から開いても、閉じたら開いたボタンに戻る
  it("選んでいるカードの、枠に収まらない画像からキーボードで開いて閉じると、開いたボタンに戻る", async () => {
    const images = Array.from({ length: THUMBNAIL_SLOTS + 1 }, (_, i) => memoImage(`i${i}`));
    fakeMemos.list = [memo("a", "メモA", { images })];
    await render(App);
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    const last = page.getByRole("button", {
      name: new RegExp(`の画像${THUMBNAIL_SLOTS + 1}を拡大表示$`),
    });
    await userEvent.click(memoCards.nth(0));
    last.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(dialog.getByRole("button", { name: "閉じる" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(last).toHaveFocus();
  });

  it("開いている間に画面が古くなったら、閉じて、更新するよう伝える知らせを選ぶ(開いたカードが止まり、閉じた後に選択を戻せないため)", async () => {
    fakeMemos.list = [memo("a", "メモA", { images: [memoImage("i")] })];
    await render(App);
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    page
      .getByRole("button", { name: /の画像1を拡大表示$/ })
      .element()
      .focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(dialog).toBeVisible();
    fakeSyncStatus.outdated = true;
    await expect.element(outdatedNotice).toHaveFocus();
    await expect.element(dialog).not.toBeInTheDocument();
  });
});

describe("止めた所・dialog の後ろで出た結果を、読み上げに出るようになってから入れる", () => {
  it("狭い画面でメニューを引き出している間に、画像を付けられなかったら、閉じたときに入れ直す。画面の下の知らせは待たせない", async () => {
    await setViewport(NARROW);
    await render(App);
    await menuButton.click();
    await expect.poll(() => isInert(memoInput.element())).toBe(true);
    dropFiles(memoInput.element(), [imageFile("a.png")]);
    const error = () => document.querySelector('form [role="alert"] li');
    await expect.poll(error, REAL_RESIZE_WAIT).not.toBeNull();
    const before = error();
    announce("カテゴリを追加しました。");
    await expect.element(page.getByText("カテゴリを追加しました。")).toBeInTheDocument();
    await menuButton.click();
    await expect.poll(error).not.toBe(before);
    expect(error()).toMatchTextContent("a.png: ");
  });

  it("画像を大きく見ている間に知らせ、サインインが要るようになって閉じたら、サインインし直してから入れる", async () => {
    fakeMemos.list = [memo("a", "メモA", { images: [memoImage("i")] })];
    await render(App);
    await page.getByRole("button", { name: /の画像1を拡大表示$/ }).click();
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    await expect.element(dialog).toBeVisible();
    announce("カテゴリを追加しました。");
    fakeSession.signInRequired = true;
    await expect.element(signInForm).toBeInTheDocument();
    await quietPeriod();
    const result = page.getByText("カテゴリを追加しました。");
    await expect.element(result).not.toBeInTheDocument();
    fakeSession.signInRequired = false;
    await expect.element(result).toBeInTheDocument();
  });
});

// どの2度目を止めるかは、stray-press のテストで確かめている。ここでは、本物の並びと画面で、別の物に当たる所を見る
describe("続けて2度押して、2度目が別の物に当たるとき", () => {
  const DOUBLE_CLICK = [0, DOUBLE_CLICK_MS];
  const ON_PURPOSE = [0, ON_PURPOSE_MS, ON_PURPOSE_MS * 2];
  const confirmDialog = page.getByRole("dialog", {
    name: "「メモj」を完全に削除します。復元できません。",
  });
  const confirmButton = page.getByRole("button", { name: "完全に削除", exact: true });
  const memosOf = (ids: string[], more: Partial<Memo> = {}) =>
    ids.map((id) => memo(id, `メモ${id}`, more));

  afterEach(() => {
    viewer.close();
  });

  it.each([
    {
      what: "メモの「×」",
      name: /を削除$/,
      prepare: () => {
        fakeMemos.list = memosOf(["a", "b", "c", "d"]);
        fakeMemos.moveToTrash.mockImplementation((id: string) => {
          fakeMemos.list = fakeMemos.list.filter((item) => item.id !== id);
        });
        return fakeMemos.moveToTrash;
      },
    },
    {
      what: "ゴミ箱の「復元」",
      name: /を復元$/,
      prepare: () => {
        fakeRoute.current = TRASH;
        fakeMemos.trashed = memosOf(["a", "b", "c", "d"], { trashedAt: 1 });
        fakeMemos.restore.mockImplementation((id: string) => {
          fakeMemos.trashed = fakeMemos.trashed.filter((item) => item.id !== id);
        });
        return fakeMemos.restore;
      },
    },
  ])("$what: 隣を巻き込まない。狙って次々に押せば、押した数だけ通す", async ({ name, prepare }) => {
    const action = prepare();
    await render(App);
    const first = page.getByRole("button", { name }).nth(0);
    const at = centerOf(first.element());
    const start = Date.now();
    await pressAt(at, DOUBLE_CLICK, { start });
    expect(action.mock.calls).toEqual([["a"]]);
    await pressAt(at, ON_PURPOSE, { start: start + 1000, hold: HOLD_MS });
    expect(action.mock.calls).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("書く欄の画像の「×」は、隣の画像を巻き込まない。狙って次々に押せば、押した数だけ外す", async () => {
    await render(App);
    const files = await Promise.all(["1", "2", "3", "4", "5"].map((name) => png(name)));
    dropFiles(memoInput.element(), files);
    const removeButtons = page.getByRole("button", { name: /^画像\dを削除$/ });
    await expect.poll(() => removeButtons.elements().length, REAL_RESIZE_WAIT).toBe(5);
    const at = centerOf(removeButtons.nth(0).element());
    const start = Date.now();
    await pressAt(at, DOUBLE_CLICK, { start });
    await expect.poll(() => removeButtons.elements().length).toBe(4);
    await pressAt(at, ON_PURPOSE, { start: start + 1000, hold: HOLD_MS });
    await expect.poll(() => removeButtons.elements().length).toBe(1);
  });

  it("狭いスマホで「完全削除」の真上に「完全に削除」が出ても、続けて2度触れただけでは消さず、確かめの画面を出したままにする", async () => {
    fakeTouchPointer();
    await emulateTouchScreen();
    await setViewport({ width: 360, height: 640 });
    fakeRoute.current = TRASH;
    fakeMemos.trashed = memosOf([..."abcdefghijklmnopqrst"], { trashedAt: 1 });
    await render(App);
    // 「完全に削除」が出る所を測ってから、カードの「完全削除」がそこに重なるまでスクロールする
    const button = page
      .getByRole("button", { name: "「メモj」を完全削除" })
      .element() as HTMLElement;
    // click() だけでは選ばれず、確かめの画面を閉じたときに、選択の戻る所がない
    button.focus();
    button.click();
    await animationsDone(document.body);
    const confirmAt = centerOf(confirmButton.element());
    await page.getByRole("button", { name: "キャンセル" }).click();
    await expect.element(confirmDialog).not.toBeInTheDocument();
    await animationsDone(document.body);
    window.scrollBy(0, centerOf(button).y - confirmAt.y);
    // 左の端を押す(テストの画面では、確かめの画面を開くとスクロールバーが消え、その幅だけ左右にずれるため)
    const at = { x: button.getBoundingClientRect().left + 4, y: centerOf(button).y };
    const start = Date.now() + 1000;
    await pressAt(at, [0], { touch: true, start });
    await animationsDone(document.body);
    expect(confirmButton.element().contains(document.elementFromPoint(at.x, at.y))).toBe(true);
    await pressAt(at, DOUBLE_CLICK.slice(1), { touch: true, start });
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
    await expect.element(confirmDialog).toBeVisible();
  });

  it("画像を開いて、2度目が絵の外に当たっても、開いたままにする", async () => {
    // 真ん中に出る正方形の絵が、上のカードに重ならない、縦に長い画面
    await setViewport({ width: 400, height: 1400 });
    fakeMemos.list = [memo("a", "メモA", { images: [memoImage("i")] })];
    await render(App);
    const open = page.getByRole("button", { name: /の画像1を拡大表示$/ });
    const at = centerOf(open.element());
    const start = Date.now();
    await pressAt(at, [0], { start });
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    const picture = dialog.getByRole("img", { name: "画像1" });
    await expect.element(picture).toBeVisible();
    expect(isOnPicture(picture.element() as HTMLImageElement, at.x, at.y)).toBe(false);
    await pressAt(at, DOUBLE_CLICK.slice(1), { start });
    await quietPeriod();
    await expect.element(dialog).toBeVisible();
    // 後から絵の外を押せば、閉じる
    await pressAt(at, [2000], { start });
    await expect.element(dialog).not.toBeInTheDocument();
  });
});

describe("ファイルを落とす", () => {
  // 書く欄・カードへの落とし方は、それぞれのテストで確かめている。ここでは、その外に落としたときだけ
  it("書く欄・カードの外にファイルを落としても、ブラウザで開かない(アプリから離れない)", async () => {
    await render(App);
    await expect.element(memoInput).toBeInTheDocument();
    const file = imageFile("a.png");
    expect(drag(document.body, "dragover", [file])).toBe(true);
    expect(drag(document.body, "drop", [file])).toBe(true);
    // 文字は、ブラウザに任せる
    expect(drag(document.body, "drop", [], "文字")).toBe(false);
  });
});

// アイコンの大きさは、置く場所で決める(Icon.svelte)。どの部品が、どの場所の大きさを使っているかを確かめる
describe("アイコンの大きさ", () => {
  // 範囲の中の、出ているアイコンの大きさ(px)を、重ねずに並べる(狭い画面用のボタン等、隠れているものは除く)。
  // 背景を塗るために絵の周りに付けた余白は、数えない
  function iconSizes(root: Element): number[] {
    const sizes = [...root.querySelectorAll("svg")]
      .filter((svg) => svg.getBoundingClientRect().width > 0)
      .map((svg) => parseFloat(getComputedStyle(svg).width));
    return [...new Set(sizes)];
  }

  it("上の列・書く欄・大きく見る画面は20px、カード・サイドバーの行は16px", async () => {
    await setViewport(WIDE);
    fakeCategories.list = [category("c1", "買い物")];
    fakeMemos.list = [memo("a", "メモA", { images: [memoImage("i1"), memoImage("i2")] })];
    fakeRoute.current = categoryRoute("c1");
    await render(App);
    await expect.element(page.getByRole("button", { name: "「買い物」を削除" })).toBeVisible();
    expect(iconSizes(page.getByRole("banner").element()), "top bar").toEqual([20]);
    expect(iconSizes(page.getByRole("navigation").element()), "sidebar").toEqual([16]);
    fakeRoute.current = ALL;
    // カードを選ぶと、画像を外す「×」と画像を添付のボタンも出る
    await userEvent.click(memoCards.nth(0));
    const form = memoInput.element().closest("form")!;
    const card = memoCards.nth(0).element().closest("article")!;
    expect(iconSizes(form), "composer").toEqual([20]);
    // カードの中で、画像を添付のボタンだけは書く欄と同じ20px(同じ部品を使い、並べて同じに見えるように)
    expect(iconSizes(card).sort(), "card").toEqual([16, 20]);
    expect(card.querySelector('[aria-label="画像を添付"] svg')!.getBoundingClientRect().width).toBe(
      20,
    );
    await userEvent.click(page.getByRole("button", { name: /の画像1を拡大表示$/ }));
    const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
    await expect.element(dialog).toBeVisible();
    expect(iconSizes(dialog.element()), "viewer").toEqual([20]);
  });

  it("画面の下の知らせの「×」は20px", async () => {
    fakeMemos.list = [memo("a", "メモA")];
    await render(App);
    await memoCards.click();
    fakeMemos.list = [];
    const close = page.getByRole("button", { name: "閉じる" });
    await expect.element(close).toBeVisible();
    expect(iconSizes(close.element())).toEqual([20]);
  });

  it("ゴミ箱のカードは16px", async () => {
    fakeMemos.trashed = [memo("t", "ゴミのメモ", { trashedAt: Date.now() })];
    fakeRoute.current = TRASH;
    await render(App);
    const card = page
      .getByRole("textbox", { name: "メモ", exact: true })
      .element()
      .closest("article")!;
    await expect.element(page.getByRole("button", { name: /^「.*」を完全削除$/ })).toBeVisible();
    expect(iconSizes(card)).toEqual([16]);
  });
});
