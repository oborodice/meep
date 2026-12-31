import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { category } from "#shared/test/categories";
import { emulateMedia, holdMouseDown } from "../../../test/chromium";
import { contrastOver, contrastWithBackground, cssColor, lineColor } from "../../../test/color";
import { isOneLine } from "../../../test/one-line";
import { centerOf, type Point } from "../../../test/point";
import { isInert } from "../../../test/inert";
import { fakeCategories, resetCategories } from "../../../test/fake-categories.svelte";
import { resetMemos } from "../../../test/fake-memos.svelte";
import { overlaps } from "../../../test/overlaps";
import { setBrowserTextSize } from "../../../test/text-size";
import { emulateTouchScreen, touchSize } from "../../../test/touch";
import { setViewport } from "../../../test/viewport";
import { fakeRoute, resetRoute } from "../../../test/fake-route.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../../test/fake-sync-status.svelte";
import { spokenLengthLabel } from "../../ui/length-label";
import { ALL, TRASH, categoryRoute } from "../routes";
import Sidebar from "./Sidebar.svelte";
import Announcer from "../../ui/Announcer.svelte";
import { expectAnnounced } from "../../../test/announced";
import { animationsDone, quietPeriod } from "../../../test/wait";
import { allowFocusLoss } from "../../../test/focus-guard";

// 本物は URL を書き換え、端末に保存するため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("../route.svelte", async () => ({
  route: (await import("../../../test/fake-route.svelte")).fakeRoute,
}));
vi.mock("../../categories/categories.svelte", async () => ({
  categories: (await import("../../../test/fake-categories.svelte")).fakeCategories,
}));
// カテゴリの削除のボタンが、中のメモを数えるため
vi.mock("../../memos/memos.svelte", async () => ({
  memos: (await import("../../../test/fake-memos.svelte")).fakeMemos,
}));
// 画面が古い間は、カテゴリを変える操作を止めるため
vi.mock("../../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

const all = page.getByRole("link", { name: "全てのメモ" });
const trash = page.getByRole("link", { name: "ゴミ箱" });
const shopping = page.getByRole("link", { name: "買い物" });
const addButton = page.getByRole("button", { name: "カテゴリを追加" });
// 名前を変えるときは、後ろに「…」(変えるカテゴリの名前)が付くため、初めの文字で探す
const nameInput = page.getByRole("textbox", { name: /^カテゴリの名前/ });

beforeEach(() => {
  resetRoute();
  resetCategories();
  resetMemos();
  resetSyncStatus();
});

// カテゴリの行の、名前の変更のボタン(削除のボタンと並べて出し入れする)
function actionsOf(name: string) {
  return page.getByRole("button", { name: `「${name}」の名前を変更` });
}

// ボタンのアイコン。マウスを乗せた・選んだときの背景はボタンの内側の枠に塗るため、色の比はアイコンで測る
function icon(button: Locator): Element {
  return button.element().querySelector("svg")!;
}

// リンクではなく、それを包む行(li)が選ばれるのを待つ
async function expectRowFocused(link: Locator) {
  await expect.poll(() => document.activeElement).toBe(link.element().closest("li"));
}

// 見えているか(ボタンは、出さない間も押せる場所に置き、包む要素ごと透明にしている)。
// 透明さは子に受け継がれた値として出ないため、ボタンから上へたどって掛け合わせる
function isShown(name: string): boolean {
  let opacity = 1;
  for (let el: Element | null = actionsOf(name).element(); el; el = el.parentElement)
    opacity *= Number(getComputedStyle(el).opacity);
  return opacity > 0;
}

it("全てのメモ・カテゴリ・ゴミ箱へのリンクを、それぞれのパスで並べる", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(all).toHaveAttribute("href", "/");
  await expect.element(shopping).toHaveAttribute("href", "/category/c1");
  await expect.element(trash).toHaveAttribute("href", "/trash");
});

it("上から、全てのメモ → カテゴリ(並びどおり) → カテゴリを足すボタン → ゴミ箱の順に並べる(足したカテゴリが出る所に、足すボタンを置く)", async () => {
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  await render(Sidebar, { onnavigate: () => {} });
  const items = page.getByRole("listitem");
  await expect.element(items.nth(0)).toHaveTextContent("全てのメモ");
  // カテゴリの行は、ボタンと確かめの画面も中に持つため、リンクで確かめる
  await expect.element(items.nth(1).getByRole("link")).toHaveTextContent("買い物");
  await expect.element(items.nth(2).getByRole("link")).toHaveTextContent("仕事");
  await expect
    .element(items.nth(3).getByRole("button", { name: "カテゴリを追加" }))
    .toBeInTheDocument();
  await expect.element(items.nth(4)).toHaveTextContent("ゴミ箱");
  await expect.element(items).toHaveLength(5);
});

it("行の間はどれも同じ(ゴミ箱の前だけ空けない)", async () => {
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  await render(Sidebar, { onnavigate: () => {} });
  const rows = page.getByRole("listitem").elements();
  const gaps = rows
    .slice(1)
    .map((row, i) => row.getBoundingClientRect().top - rows[i].getBoundingClientRect().bottom);
  expect(new Set(gaps).size).toBe(1);
});

it("カテゴリがなくても、足すボタンを出す(最初のカテゴリを足せるように)", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(addButton).toBeVisible();
});

describe("行とボタンの大きさ", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物")];
  });

  const height = (locator: Locator) => locator.element().getBoundingClientRect().height;
  const rows = () => [all, shopping, addButton, trash];
  const actions = () => [
    actionsOf("買い物"),
    page.getByRole("button", { name: "「買い物」を削除" }),
  ];

  it("指で触る端末(スマホ)では、どの行(全てのメモ・カテゴリ・カテゴリを追加・ゴミ箱)も、指で押しやすい高さにする", async () => {
    await emulateTouchScreen();
    await render(Sidebar, { onnavigate: () => {} });
    for (const row of rows()) expect(height(row), row.element().textContent!).toBe(touchSize());
  });

  it("指で触る端末で高くした行は、中身(名前・アイコン)を上下の真ん中に置く", async () => {
    await emulateTouchScreen();
    await render(Sidebar, { onnavigate: () => {} });
    // 余白(文字の上の端を切らないための、上だけの余白)を除いた、中身の真ん中
    const middle = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect();
      const { paddingTop, paddingBottom } = getComputedStyle(element);
      return (top + parseFloat(paddingTop) + bottom - parseFloat(paddingBottom)) / 2;
    };
    for (const row of rows())
      expect(middle(row.element().firstElementChild!), row.element().textContent!).toBeCloseTo(
        middle(row.element()),
        0,
      );
  });

  it("指で触る端末では、名前の変更と削除のボタンも、指で押しやすい大きさにする", async () => {
    await emulateTouchScreen();
    await render(Sidebar, { onnavigate: () => {} });
    for (const button of actions()) {
      const box = button.element().getBoundingClientRect();
      expect([box.width, box.height]).toEqual([touchSize(), touchSize()]);
    }
  });

  it.each([
    ["マウスが主の端末(PC)", async () => {}],
    ["指で触る端末(スマホ)", emulateTouchScreen],
  ])(
    "%sで、行が名前の入力欄に変わっても(名前の変更・カテゴリの追加)、行の高さは変わらない",
    async (_, emulate) => {
      await emulate();
      await render(Sidebar, { onnavigate: () => {} });
      const rowHeight = (locator: Locator) =>
        locator.element().closest("li")!.getBoundingClientRect().height;
      for (const [row, open] of [
        [shopping, actionsOf("買い物")],
        [addButton, addButton],
      ]) {
        const before = rowHeight(row);
        await open.click();
        await expect.element(nameInput).toBeVisible();
        expect(rowHeight(nameInput)).toBe(before);
        await userEvent.keyboard("{Escape}");
      }
    },
  );

  it("マウスが主の端末(PC)では、どの行(全てのメモ・カテゴリ・カテゴリを追加・ゴミ箱)も同じ高さにする", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    for (const row of rows())
      expect(height(row), row.element().textContent!).toBe(height(shopping));
  });

  it("マウスが主の端末(PC)では、行もボタンも小さいまま(並びを詰めておく)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    for (const element of [...rows(), ...actions()])
      expect(height(element), element.element().textContent!).toBeLessThan(touchSize());
  });
});

it("足すボタンを押すと、同じ場所が名前の入力欄に変わり、終えたら足すボタンに戻る", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(nameInput).not.toBeInTheDocument();
  await addButton.click();
  const items = page.getByRole("listitem");
  await expect
    .element(items.nth(2).getByRole("textbox", { name: "カテゴリの名前" }))
    .toBeInTheDocument();
  await expect.element(addButton).not.toBeInTheDocument();
  await expect.element(items.nth(3)).toHaveTextContent("ゴミ箱");
  await userEvent.keyboard("{Escape}");
  await expect.element(nameInput).not.toBeInTheDocument();
  await expect.element(addButton).toBeVisible();
});

describe("カテゴリを足し終えたときに選ぶ場所(入力欄は消えるため)", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物")];
    // 本物と同じく、足したカテゴリを並びの一番下に足して返す
    fakeCategories.add.mockImplementation((name: string) => {
      const added = category("new", name);
      fakeCategories.list = [...fakeCategories.list, added];
      return added;
    });
  });

  it("Enter で足したら、足したカテゴリの行を選ぶ", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await addButton.click();
    await userEvent.keyboard("仕事{Enter}");
    await expect.element(page.getByRole("link", { name: "仕事" })).toHaveFocus();
  });

  it.each([
    ["Esc でやめた", "仕事{Escape}"],
    ["空のまま終えた", "{Enter}"],
  ])("%sら、「カテゴリを追加」に戻る", async (_, keys) => {
    await render(Sidebar, { onnavigate: () => {} });
    await addButton.click();
    await userEvent.keyboard(keys);
    await expect.element(addButton).toHaveFocus();
  });

  it("外を押して離れたときは、選択は押した所のまま", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await addButton.click();
    await userEvent.keyboard("仕事");
    await userEvent.click(document.body);
    await expect.element(page.getByRole("link", { name: "仕事" })).toBeInTheDocument();
    await quietPeriod();
    expect(document.activeElement).toBe(document.body);
  });

  it("ほかのアプリに移って離れたときは、足さずに入力欄を残し、戻ってから離れたら足す", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await addButton.click();
    await userEvent.keyboard("仕事");
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    (nameInput.element() as HTMLInputElement).blur();
    await quietPeriod();
    expect(fakeCategories.add).not.toHaveBeenCalled();
    await expect.element(nameInput).toHaveValue("仕事");
    hasFocus.mockRestore();
    (nameInput.element() as HTMLInputElement).focus();
    await userEvent.tab();
    expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("仕事");
  });

  it("Tab で離れたら、足したカテゴリの画面には移らず、次の行(ゴミ箱)を選ぶ", async () => {
    const onnavigate = vi.fn();
    await render(Sidebar, { onnavigate });
    await addButton.click();
    await userEvent.keyboard("仕事");
    await userEvent.tab();
    await expect.element(page.getByRole("link", { name: "仕事" })).toBeInTheDocument();
    await quietPeriod();
    await expect.element(trash).toHaveFocus();
    expect(fakeRoute.go).not.toHaveBeenCalled();
    expect(onnavigate).not.toHaveBeenCalled();
  });
});

describe("カテゴリを消したときに選ぶ場所(押したボタンは行ごと消えるため)", () => {
  // 本物と同じく、消したカテゴリを並びから外す
  beforeEach(() => {
    fakeCategories.remove.mockImplementation((id: string) => {
      fakeCategories.list = fakeCategories.list.filter((item) => item.id !== id);
    });
  });

  async function remove(name: string) {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(page.getByRole("button", { name: `「${name}」を削除` }), { force: true });
    await page
      .getByRole("dialog", { name: /を削除します/ })
      .getByRole("button", { name: "削除" })
      .click();
  }

  it("次のカテゴリの行を選ぶ", async () => {
    fakeCategories.list = [
      category("c1", "買い物"),
      category("c2", "仕事"),
      category("c3", "旅行"),
    ];
    await remove("仕事");
    await expect.element(page.getByRole("link", { name: "旅行" })).toHaveFocus();
  });

  it("一番下のカテゴリなら、前のカテゴリの行を選ぶ", async () => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
    await remove("仕事");
    await expect.element(shopping).toHaveFocus();
  });

  it("ほかにカテゴリがなければ、全てのメモを選ぶ", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await remove("買い物");
    await expect.element(all).toHaveFocus();
  });
});

describe("選んでいる行のカテゴリが、ほかの端末・タブで消されたとき", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  });
  const removeShopping = () => (fakeCategories.list = [category("c2", "仕事")]);
  const work = page.getByRole("link", { name: "仕事" });

  const removeButton = page.getByRole("button", { name: "「買い物」を削除" });

  it.each([
    ["リンク", async () => (shopping.element() as HTMLElement).focus()],
    ["削除のボタン", async () => (removeButton.element() as HTMLElement).focus()],
    [
      "名前の入力欄",
      async () => {
        await userEvent.click(actionsOf("買い物"), { force: true });
        await expect.element(nameInput).toHaveFocus();
        await userEvent.keyboard("食べ物");
      },
    ],
    [
      "削除の確かめの画面",
      async () => {
        await userEvent.click(removeButton, { force: true });
        await expect.element(page.getByRole("dialog")).toBeVisible();
      },
    ],
  ])(
    "%sなら、リンクではなく、隣の行そのものを選ぶ(気付かずに打った Enter で、隣のカテゴリを開かないように)",
    async (_, focus) => {
      await render(Sidebar, { onnavigate: () => {} });
      await focus();
      removeShopping();
      await expectRowFocused(work);
      await userEvent.keyboard("{Enter}");
      expect(fakeRoute.go).not.toHaveBeenCalled();
      // Tab なら、その行のリンクから続けられる
      await userEvent.tab();
      await expect.element(work).toHaveFocus();
    },
  );

  it("ほかにカテゴリがなければ、「全てのメモ」の行を選ぶ", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await render(Sidebar, { onnavigate: () => {} });
    (shopping.element() as HTMLElement).focus();
    fakeCategories.list = [];
    await expectRowFocused(all);
  });

  it("前にここでほかのカテゴリを消していても、行を選ぶ", async () => {
    fakeCategories.remove.mockImplementation((id: string) => {
      fakeCategories.list = fakeCategories.list.filter((item) => item.id !== id);
    });
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(removeButton, { force: true });
    await page.getByRole("dialog").getByRole("button", { name: "削除" }).click();
    await expect.element(work).toHaveFocus();
    fakeCategories.list = [];
    await expectRowFocused(all);
  });

  it("キーボードを使っていたら、選んだ行に、リンクと同じ所に線を出す", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    const lineOf = (element: Element) => {
      const { outlineStyle, outlineWidth, outlineOffset, outlineColor, borderRadius } =
        getComputedStyle(element);
      return { outlineStyle, outlineWidth, outlineOffset, outlineColor, borderRadius };
    };
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(shopping).toHaveFocus();
    const before = lineOf(shopping.element());
    expect(before.outlineStyle).toBe("solid");
    removeShopping();
    await expectRowFocused(work);
    const row = work.element().closest("li")!;
    expect(lineOf(row)).toEqual(before);
    expect(row.getBoundingClientRect().toJSON()).toEqual(
      work.element().getBoundingClientRect().toJSON(),
    );
  });

  it("ほかの行を選んでいたら、そのまま", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    (work.element() as HTMLElement).focus();
    removeShopping();
    await expect.element(shopping).not.toBeInTheDocument();
    await quietPeriod();
    await expect.element(work).toHaveFocus();
  });
});

describe("カテゴリの名前の変更(入力欄の動きは CategoryNameInput のテスト)", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  });

  it("鉛筆を押すと、その行が今の名前の入力欄に変わり、ほかの行はそのまま", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    const items = page.getByRole("listitem");
    await expect
      .element(items.nth(1).getByRole("textbox", { name: "カテゴリの名前「買い物」" }))
      .toHaveValue("買い物");
    await expect.element(shopping).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "仕事" })).toBeVisible();
  });

  it("ほかのアプリに移って離れたときは、変えずに入力欄を残し、戻ってから離れたら変える", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    await userEvent.keyboard("食べ物");
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    (nameInput.element() as HTMLInputElement).blur();
    await quietPeriod();
    expect(fakeCategories.rename).not.toHaveBeenCalled();
    await expect.element(nameInput).toHaveValue("食べ物");
    hasFocus.mockRestore();
    (nameInput.element() as HTMLInputElement).focus();
    await userEvent.tab();
    expect(fakeCategories.rename).toHaveBeenCalledExactlyOnceWith("c1", "食べ物");
  });

  it("入力欄にマウスを乗せると、文字を書く形になる(一覧の項目と同じ指の形にしない)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    await userEvent.hover(nameInput);
    expect(getComputedStyle(nameInput.element()).cursor).toBe("text");
  });

  it("入力欄を押している間も、選んでいる間も、背景は入力欄の色のまま(一覧の項目の濃い背景・薄い灰色にしない)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    const input = nameInput.element();
    // 入力欄の色(daisyUI の入力欄の背景。ページと同じ色)
    const expected = cssColor("var(--color-base-100)");
    await userEvent.hover(nameInput);
    expect(getComputedStyle(input).backgroundColor).toBe(expected);
    // 押している間(:active)。マウスのボタンを押したままにする
    await holdMouseDown(input);
    expect(input.matches(":active")).toBe(true);
    expect(getComputedStyle(input).backgroundColor).toBe(expected);
  });

  it("Enter で名前を変え、行に戻って、その行のリンクを選ぶ(キーボードで続けて動けるように)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    await userEvent.keyboard("食べ物{Enter}");
    expect(fakeCategories.rename).toHaveBeenCalledExactlyOnceWith("c1", "食べ物");
    await expect.element(nameInput).not.toBeInTheDocument();
    await expect.element(page.getByRole("listitem").nth(1).getByRole("link")).toHaveFocus();
  });

  it("Esc では変えずに行に戻り、その行のリンクを選ぶ", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    await userEvent.keyboard("食べ物{Escape}");
    expect(fakeCategories.rename).not.toHaveBeenCalled();
    await expect.element(shopping).toHaveFocus();
  });

  it("外を押して離れたときは、書いた名前で変え、選択は押した所のまま", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    await userEvent.keyboard("食べ物");
    await userEvent.click(document.body);
    expect(fakeCategories.rename).toHaveBeenCalledExactlyOnceWith("c1", "食べ物");
    await expect.element(nameInput).not.toBeInTheDocument();
    await expect.element(shopping).not.toHaveFocus();
  });

  describe("読み上げに伝えること", () => {
    // 伝えないことは、その場で見る(待つと、伝えても、出しておく時間が過ぎて消えるため)
    const announced = page.getByRole("status").getByText("カテゴリの名前を変更しました。");

    async function rename(keys: string) {
      await render(Announcer);
      await render(Sidebar, { onnavigate: () => {} });
      await userEvent.click(actionsOf("買い物"), { force: true });
      await userEvent.keyboard(keys);
    }

    it("離れて変えたら、変えたことを伝える(離れた先を読むだけでは、分からないため)", async () => {
      fakeCategories.rename.mockReturnValue(true);
      await rename("食べ物");
      await expectAnnounced("カテゴリの名前を変更しました。", () => userEvent.click(document.body));
    });

    it("Enter で変えたら、伝えない(選び直す行の、新しい名前を読むため)", async () => {
      fakeCategories.rename.mockReturnValue(true);
      await rename("食べ物{Enter}");
      await expect.element(shopping).toHaveFocus();
      expect(announced.query()).toBeNull();
    });

    it("離れても、変えなかったら(ほかで消された等)、伝えない", async () => {
      fakeCategories.rename.mockReturnValue(false);
      await rename("食べ物");
      await userEvent.click(document.body);
      await expect.element(nameInput).not.toBeInTheDocument();
      expect(announced.query()).toBeNull();
    });
  });
});

describe("長すぎる名前を書いているとき(終えないことは CategoryNameInput のテスト)", () => {
  const TOO_LONG = "あ".repeat(MAX_CATEGORY_NAME_LENGTH + 1);
  const work = page.getByRole("link", { name: "仕事" });
  // 知らせの枠(注意の印と文を包む)。入力欄のすぐ後に置く
  const bubble = () => nameInput.first().element().nextElementSibling as HTMLElement;
  // 押しを通す知らせは、一番手前の要素として見つからないため、少しの間だけ受けさせて、その点で手前にあるかを見る
  function isInFront(element: Element, { x, y }: Point): boolean {
    bubble().style.pointerEvents = "auto";
    const front = document.elementFromPoint(x, y);
    bubble().style.pointerEvents = "";
    return element.contains(front);
  }

  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  });

  async function renameTooLong(name = "買い物") {
    await userEvent.click(actionsOf(name), { force: true });
    await nameInput.fill(TOO_LONG);
    await expect.element(page.getByText("名前が長すぎます")).toBeVisible();
  }

  it.each([
    ["変えるとき", () => actionsOf("買い物"), work],
    ["足すとき", () => addButton, trash],
  ])(
    "%s、知らせは、入力欄のすぐ下に重ねて出し、下の行を動かさず、押すのも邪魔しない",
    async (_, open, below) => {
      await render(Sidebar, { onnavigate: () => {} });
      const before = below.element().getBoundingClientRect().toJSON();
      await userEvent.click(open(), { force: true });
      await nameInput.fill(TOO_LONG);
      await expect.element(page.getByText("名前が長すぎます")).toBeVisible();
      expect(below.element().getBoundingClientRect().toJSON()).toEqual(before);
      const box = bubble().getBoundingClientRect();
      const input = nameInput.element().getBoundingClientRect();
      expect(box.top).toBeCloseTo(input.bottom, 0);
      expect(box.left).toBeCloseTo(input.left, 0);
      const middle = centerOf(bubble());
      expect(document.elementFromPoint(middle.x, middle.y)?.closest("a")).toBe(below.element());
      expect(isInFront(bubble(), middle)).toBe(true);
      // 下の行の文字が透けない(一覧の形が付ける、背景が変わる動きを待つ)
      await animationsDone(bubble());
      const style = getComputedStyle(bubble());
      expect(style.backgroundColor).toBe(cssColor("var(--color-base-200)"));
      // 背景は下の行とほとんど同じ色のため、枠の線で見分ける
      expect([style.borderTopWidth, style.borderTopColor]).toEqual(["1px", lineColor()]);
    },
  );

  it("長すぎない間は、枠も出さない", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await userEvent.click(actionsOf("買い物"), { force: true });
    await expect.element(nameInput).toHaveFocus();
    const { width, height } = bubble().getBoundingClientRect();
    expect([width, height]).toEqual([0, 0]);
  });

  it.each([
    ["カテゴリの行", "買い物", work],
    ["カテゴリを追加", "仕事", addButton],
  ])(
    "Tab で下の行(%s)に移ったら、その行を知らせより手前に出す(選んでいる所が隠れないように)",
    async (_, renamed, below) => {
      await render(Sidebar, { onnavigate: () => {} });
      await renameTooLong(renamed);
      await userEvent.tab();
      await expect.element(below).toHaveFocus();
      expect(isInFront(below.element(), centerOf(below.element()))).toBe(true);
      // 下が透けない
      const row = below.element().closest("li")!;
      expect(getComputedStyle(row).backgroundColor).toBe(cssColor("var(--color-base-100)"));
    },
  );

  it("入力欄を離れて、知らせの下にない行を選んでも、知らせを下の行より手前に出す", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    (trash.element() as HTMLElement).focus();
    await expect.element(trash).toHaveFocus();
    expect(isInFront(bubble(), centerOf(bubble()))).toBe(true);
  });

  it("知らせの下の行を、ほかで消されたカテゴリの隣として選んだときも、その行を知らせより手前に出す", async () => {
    const rest = [category("c1", "買い物"), category("c3", "旅行")];
    fakeCategories.list = [rest[0], category("c2", "仕事"), rest[1]];
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    await userEvent.tab();
    await expect.element(work).toHaveFocus();
    fakeCategories.list = rest;
    const travel = page.getByRole("link", { name: "旅行" });
    await expectRowFocused(travel);
    const row = travel.element().closest("li")!;
    expect(isInFront(row, centerOf(row))).toBe(true);
    // 下が透けない
    expect(getComputedStyle(row).backgroundColor).toBe(cssColor("var(--color-base-100)"));
  });

  it("画面の下の端にある行を名前の入力欄に変えても、知らせが画面に入る", async () => {
    fakeCategories.list = Array.from({ length: 60 }, (_, i) => category(`c${i}`, `カテゴリ${i}`));
    await render(Sidebar, { onnavigate: () => {} });
    const rename = actionsOf("カテゴリ30").element() as HTMLElement;
    rename.closest("li")!.scrollIntoView({ block: "end" });
    rename.click();
    await nameInput.fill(TOO_LONG);
    await expect.element(page.getByText("名前が長すぎます")).toBeVisible();
    expect(bubble().getBoundingClientRect().bottom).toBeLessThanOrEqual(innerHeight);
  });

  it("ほかの画面に移っても、変えずに入力欄と書いた名前を残す", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    await work.click();
    expect(fakeRoute.go).toHaveBeenCalledExactlyOnceWith(categoryRoute("c2"));
    await expect.element(nameInput).toHaveValue(TOO_LONG);
    expect(fakeCategories.rename).not.toHaveBeenCalled();
  });

  it("ほかの行の名前も変え始めたら、入力欄を両方出し(書いている方を、知らせより手前に)、終えた方だけを閉じる", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    await userEvent.click(actionsOf("仕事"), { force: true });
    const second = nameInput.nth(1);
    await expect.element(second).toHaveFocus();
    expect(isInFront(second.element(), centerOf(second.element()))).toBe(true);
    await userEvent.keyboard("副業{Enter}");
    expect(fakeCategories.rename).toHaveBeenCalledExactlyOnceWith("c2", "副業");
    await expect.element(work).toHaveFocus();
    await expect.element(nameInput).toHaveValue(TOO_LONG);
  });

  it("長すぎる名前の入力欄が2つあるとき、それぞれに自分の知らせを結び付ける", async () => {
    const longer = `${TOO_LONG}い`;
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    await userEvent.click(actionsOf("仕事"), { force: true });
    await nameInput.nth(1).fill(longer);
    for (const [i, name] of [TOO_LONG, longer].entries())
      await expect
        .element(nameInput.nth(i))
        .toHaveAccessibleDescription(
          expect.stringContaining(spokenLengthLabel(name, MAX_CATEGORY_NAME_LENGTH)),
        );
  });

  it("そのカテゴリがほかの端末・タブで消されたら、変えずに入力欄を閉じ、隣の行を選ぶ", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    fakeCategories.list = [category("c2", "仕事")];
    await expectRowFocused(work);
    await expect.element(nameInput).not.toBeInTheDocument();
    expect(fakeCategories.rename).not.toHaveBeenCalled();
  });

  it("選んでいる隣の行のカテゴリが消されたら、入力欄の行を飛ばして、その先の行を選ぶ", async () => {
    const rest = [category("c1", "買い物"), category("c2", "仕事")];
    fakeCategories.list = [category("c0", "本"), ...rest];
    await render(Sidebar, { onnavigate: () => {} });
    await renameTooLong();
    (page.getByRole("link", { name: "本" }).element() as HTMLElement).focus();
    fakeCategories.list = rest;
    await expectRowFocused(work);
    await expect.element(nameInput).toHaveValue(TOO_LONG);
  });
});

describe("カテゴリの名前の変更と削除のボタン", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
    fakeRoute.current = categoryRoute("c1");
  });

  it("カテゴリの行にだけ置く(全てのメモ・ゴミ箱には置かない)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    const items = page.getByRole("listitem");
    for (const [i, name] of [
      [1, "買い物"],
      [2, "仕事"],
    ] as const) {
      const row = items.nth(i);
      await expect
        .element(row.getByRole("button", { name: `「${name}」の名前を変更` }))
        .toBeInTheDocument();
      await expect
        .element(row.getByRole("button", { name: `「${name}」を削除` }))
        .toBeInTheDocument();
    }
    await expect.element(items.nth(0).getByRole("button")).not.toBeInTheDocument();
    // ゴミ箱の行
    await expect.element(items.nth(4).getByRole("button")).not.toBeInTheDocument();
  });

  it("今の画面の行にはいつも出し、ほかの行には、マウスを乗せたときだけ出す", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    expect(isShown("買い物")).toBe(true);
    expect(isShown("仕事")).toBe(false);
    await userEvent.hover(page.getByRole("link", { name: "仕事" }));
    await expect.poll(() => isShown("仕事")).toBe(true);
    await userEvent.hover(page.getByRole("link", { name: "全てのメモ" }));
    await expect.poll(() => isShown("仕事")).toBe(false);
  });

  it("Tab で選んだときも出す(キーボードでも使えるように)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    actionsOf("仕事").element().focus();
    await expect.poll(() => isShown("仕事")).toBe(true);
  });

  it("行のリンクを選んだときも出す(キーボードで、次の Tab で行く先が見えるように)。出しても行の形は変わらない", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    const work = page.getByRole("link", { name: "仕事" });
    const before = work.element().getBoundingClientRect().toJSON();
    work.element().focus();
    await expect.poll(() => isShown("仕事")).toBe(true);
    expect(work.element().getBoundingClientRect().toJSON()).toEqual(before);
    await userEvent.tab();
    await expect.element(actionsOf("仕事")).toHaveFocus();
  });

  it("指で触る端末(スマホ)では、どの行にもいつも出す", async () => {
    await emulateTouchScreen();
    await render(Sidebar, { onnavigate: () => {} });
    await expect.poll(() => isShown("仕事")).toBe(true);
    expect(isShown("買い物")).toBe(true);
  });

  it("ボタンにマウスを乗せても・押しても、2つのボタンを包む枠には背景を出さない(daisyUI の一覧が、行の項目と同じく塗るため)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    const button = actionsOf("仕事");
    const wrapper = button.element().closest("li > *")!;
    await userEvent.hover(button);
    // 色が少しずつ変わり終わるのを待つ(daisyUI の一覧の色の変わり方は0.2秒)
    await animationsDone(wrapper);
    expect(getComputedStyle(wrapper).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(wrapper).cursor).toBe("auto");
    await holdMouseDown(button.element());
    await animationsDone(wrapper);
    expect(getComputedStyle(wrapper).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("マウスを乗せたときの背景は、行の上下の端まで届かせない(ボタンより一回り小さく塗る)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    const button = actionsOf("仕事");
    await userEvent.hover(button);
    const painted = button.element().firstElementChild as HTMLElement;
    await expect.poll(() => getComputedStyle(painted).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(button.element()).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    const row = page.getByRole("link", { name: "仕事" }).element().getBoundingClientRect();
    const area = painted.getBoundingClientRect();
    expect(area.top).toBeGreaterThanOrEqual(row.top + 2);
    expect(area.bottom).toBeLessThanOrEqual(row.bottom - 2);
  });

  it("Tab で選んだときも、ボタンの内側の枠に背景を出す(どこにいるかが分かるように)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    const button = actionsOf("仕事");
    page.getByRole("link", { name: "仕事" }).element().focus();
    await userEvent.keyboard("{Tab}");
    await expect.element(button).toHaveFocus();
    const painted = button.element().firstElementChild as HTMLElement;
    await expect.poll(() => getComputedStyle(painted).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("ハイコントラストの表示では、マウスを乗せても背景を出さない(ほかのアイコンだけのボタンと同じ)", async () => {
    await emulateMedia([{ name: "forced-colors", value: "active" }]);
    await render(Sidebar, { onnavigate: () => {} });
    const button = actionsOf("仕事");
    await userEvent.hover(button);
    const painted = button.element().firstElementChild!;
    await expect.poll(() => painted.matches(":hover")).toBe(true);
    // 出していれば、画面の地の色(Canvas)に重ねると色が変わる
    expect(contrastOver(getComputedStyle(painted).backgroundColor, [cssColor("Canvas")])).toBe(1);
  });

  // 今の画面の行は青く塗り、ほかの行は塗らない。どちらの行でも、どの状態でも、アイコンが背景から見分けられる
  // (WCAG がアイコン等に求める 3:1 以上)。明るいテーマ・暗いテーマの両方で確かめる
  it.each(["light", "dark"])(
    "アイコンは背景にまぎれない(今の画面の行・ほかの行の、そのまま・マウスを乗せた・Tab で選んだとき。%s のテーマ)",
    async (theme) => {
      // テーマは、テストの終わりに browser-setup.ts が戻す
      document.documentElement.dataset.theme = theme;
      await render(Sidebar, { onnavigate: () => {} });
      for (const name of ["買い物", "仕事"]) {
        const buttons = [
          page.getByRole("button", { name: `「${name}」の名前を変更` }),
          page.getByRole("button", { name: `「${name}」を削除` }),
        ];
        // そのまま(出しているのは今の画面の行だけ)
        if (name === "買い物")
          for (const button of buttons)
            expect(
              await contrastWithBackground(icon(button)),
              `${name} at rest`,
            ).toBeGreaterThanOrEqual(3);
        for (const button of buttons) {
          await userEvent.hover(button);
          expect(
            await contrastWithBackground(icon(button)),
            `${name} hovered`,
          ).toBeGreaterThanOrEqual(3);
        }
        // マウスを外し、キーボードで1つ前の要素から Tab で移る(Tab で選んだときだけの見た目にするため)
        await userEvent.hover(all);
        for (const button of buttons) {
          const before = [...document.querySelectorAll("a, button")];
          (before[before.indexOf(button.element()) - 1] as HTMLElement).focus();
          await userEvent.keyboard("{Tab}");
          await expect.element(button).toHaveFocus();
          expect(await contrastWithBackground(icon(button)), `${name} Tab`).toBeGreaterThanOrEqual(
            3,
          );
        }
      }
    },
  );

  // 指で触る端末では、ボタンを大きくするため、名前を切る所も手前にずらす
  it.each([
    ["マウスが主の端末", async () => {}],
    ["指で触る端末", emulateTouchScreen],
  ])(
    "長い名前は、ボタンのすぐ手前で切る(名前とボタンが重ならず、間も空けすぎない。%s)",
    async (_, emulate) => {
      await emulate();
      const long = "とても長いカテゴリの名前".repeat(4);
      fakeCategories.list = [category("c1", long)];
      await render(Sidebar, { onnavigate: () => {} });
      const name = page.getByRole("link", { name: long }).element().querySelector("span")!;
      const gap =
        actionsOf(long).element().getBoundingClientRect().left - name.getBoundingClientRect().right;
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(8);
    },
  );
});

it("カテゴリの変化(足す・名前を変える)が、並びに出る", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  fakeCategories.list = [category("c1", "買い物")];
  await expect.element(shopping).toBeInTheDocument();
  fakeCategories.list = [category("c1", "食べ物")];
  await expect.element(page.getByRole("link", { name: "食べ物" })).toBeInTheDocument();
});

it("今の画面のリンクに、今の画面だと印を付ける(カテゴリは ID で見分ける)", async () => {
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  fakeRoute.current = TRASH;
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(trash).toHaveAttribute("aria-current", "page");
  await expect.element(all).not.toHaveAttribute("aria-current");
  fakeRoute.current = categoryRoute("c1");
  await expect.element(shopping).toHaveAttribute("aria-current", "page");
  await expect
    .element(page.getByRole("link", { name: "仕事" }))
    .not.toHaveAttribute("aria-current");
  fakeRoute.current = ALL;
  await expect.element(all).toHaveAttribute("aria-current", "page");
});

it.each(["light", "dark"])(
  "今の画面の行は、アプリの青を薄く塗り、文字は読める色にする(daisyUI の既定の黒にしない。%s のテーマ)",
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    fakeRoute.current = ALL;
    await render(Sidebar, { onnavigate: () => {} });
    const link = all.element();
    expect(getComputedStyle(link).backgroundColor).toBe(
      cssColor("color-mix(in oklab, var(--color-primary) 20%, transparent)"),
    );
    expect(await contrastWithBackground(link)).toBeGreaterThanOrEqual(4.5);
  },
);

it("今の画面の行は、文字を太くする(色だけで分けないように)", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  fakeRoute.current = categoryRoute("c1");
  await render(Sidebar, { onnavigate: () => {} });
  expect(getComputedStyle(shopping.element()).fontWeight).toBe("700");
  for (const other of [all, trash])
    expect(getComputedStyle(other.element()).fontWeight).toBe("400");
});

// 行の左の端の縦の線(::before)。ない行では null
function barOf(link: Locator) {
  const style = getComputedStyle(link.element(), "::before");
  if (style.content === "none") return null;
  return { style, row: link.element().getBoundingClientRect() };
}

it("今の画面の行には、左の端の内側に、文字の色の縦の線を引く(飾りで、読み上げには出さない)。ほかの行には引かない", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  fakeRoute.current = categoryRoute("c1");
  await render(Sidebar, { onnavigate: () => {} });
  const bar = barOf(shopping)!;
  expect(bar).not.toBeNull();
  expect(bar.style.position).toBe("absolute");
  expect(bar.style.width).toBe("3px");
  expect(bar.style.left).toBe("4px");
  expect(bar.style.top).toBe("8px");
  expect(bar.style.bottom).toBe("8px");
  expect(bar.style.backgroundColor).toBe(cssColor("var(--color-base-content)"));
  expect(bar.style.content).toBe('""');
  await expect.element(shopping).toHaveAccessibleName("買い物");
  for (const other of [all, trash]) expect(barOf(other)).toBeNull();
});

it.each(["light", "dark"])(
  "縦の線は、青を薄く塗った今の画面の行の上でも見分けられる(コントラスト比 3 以上。%s のテーマ)",
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    fakeRoute.current = ALL;
    await render(Sidebar, { onnavigate: () => {} });
    const barColor = barOf(all)!.style.backgroundColor;
    expect(await contrastWithBackground(all.element(), barColor)).toBeGreaterThanOrEqual(3);
  },
);

it("ハイコントラストの表示でも、縦の線を消さずに、ふつうの文字の色(CanvasText)で描く", async () => {
  await emulateMedia([{ name: "forced-colors", value: "active" }]);
  fakeRoute.current = ALL;
  await render(Sidebar, { onnavigate: () => {} });
  const nav = page.getByRole("navigation", { name: "メニュー" }).element();
  expect(barOf(all)!.style.backgroundColor).toBe(getComputedStyle(nav).color);
  expect(getComputedStyle(nav).color).not.toBe(getComputedStyle(nav).backgroundColor);
});

it("ハイコントラストの表示でも、今の画面の行(太い文字)と、選んだ行(線)を見分けられる(daisyUI は今の画面の行も線で囲み、同じ形になるため)", async () => {
  await emulateMedia([{ name: "forced-colors", value: "active" }]);
  fakeRoute.current = ALL;
  await render(Sidebar, { onnavigate: () => {} });
  focusByKeyboard(trash.element());
  const current = getComputedStyle(all.element());
  const focused = getComputedStyle(trash.element());
  expect(current.fontWeight).toBe("700");
  expect(current.outlineStyle).toBe("none");
  expect(focused.fontWeight).toBe("400");
  expect(focused.outlineStyle).toBe("solid");
  // 今の画面の行を選んだときは、線を出す
  focusByKeyboard(all.element());
  expect(getComputedStyle(all.element()).outlineStyle).toBe("solid");
});

it("長い名前は1行で切り、マウスを乗せると全体が出る(title)", async () => {
  const long = "とても長いカテゴリの名前".repeat(4);
  fakeCategories.list = [category("c1", long)];
  await render(Sidebar, { onnavigate: () => {} });
  const link = page.getByRole("link", { name: long });
  await expect.element(link).toHaveAttribute("title", long);
  // 1行に収まり(高さが1行分のまま)、名前は横にはみ出さずに切れている
  const text = link.element().querySelector("span");
  if (!text) throw new Error("No name element");
  expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
  expect(isOneLine(text)).toBe(true);
});

describe("指で触る端末(スマホ)の、長い名前", () => {
  const rowOf = (name: string) => page.getByRole("link", { name, exact: true }).element();
  const boxOf = (element: Element) => element.getBoundingClientRect();

  it.each([
    ["空白のある名前", "買い物リスト 食料品", "買い物リスト 日用品"],
    ["空白のない英語の名前", "shoppinglistgroceries", "shoppinglisthousehold"],
  ])("2行まで折り返し、初めが似た名前も終わりまで出す(%s)", async (_, ...names) => {
    await emulateTouchScreen();
    fakeCategories.list = names.map((name, i) => category(`c${i}`, name));
    await render(Sidebar, { onnavigate: () => {} });
    for (const name of names) {
      const text = rowOf(name).querySelector("span")!;
      const { lineHeight } = getComputedStyle(text);
      expect(boxOf(text).height).toBeGreaterThanOrEqual(2 * parseFloat(lineHeight));
      expect(text.scrollHeight).toBeLessThanOrEqual(text.clientHeight);
      expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
    }
  });

  it("行間より背の高い文字(絵文字・「É」等)の上の端を切らない", async () => {
    await emulateTouchScreen();
    fakeCategories.list = [category("c1", "É🍎果物")];
    await render(Sidebar, { onnavigate: () => {} });
    const text = rowOf("É🍎果物").querySelector("span")!;
    // 文字の範囲は、行間ではなく、字体の背の高さで測られる
    const letters = document.createRange();
    letters.selectNodeContents(text);
    expect(boxOf(text).top).toBeLessThanOrEqual(letters.getBoundingClientRect().top);
    expect(boxOf(rowOf("É🍎果物")).height).toBe(touchSize());
  });

  it("2行に収まらなければ切り、行の高さは、1行の名前の行と変わらない(名前の入力欄に変わっても、下の行が動かないように)", async () => {
    await emulateTouchScreen();
    const long = "とても長いカテゴリの名前".repeat(4);
    fakeCategories.list = [category("c1", long)];
    await render(Sidebar, { onnavigate: () => {} });
    const text = rowOf(long).querySelector("span")!;
    expect(text.scrollHeight).toBeGreaterThan(text.clientHeight);
    expect(boxOf(rowOf(long)).height).toBe(touchSize());
    expect(boxOf(text).top).toBeGreaterThan(boxOf(rowOf(long)).top);
    expect(boxOf(text).bottom).toBeLessThan(boxOf(rowOf(long)).bottom);
  });
});

it("押したら、ページを読み込み直さずに画面を切り替え、選んだことを知らせる", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  const onnavigate = vi.fn();
  await render(Sidebar, { onnavigate });
  await trash.click();
  expect(fakeRoute.go).toHaveBeenCalledWith(TRASH);
  await shopping.click();
  expect(fakeRoute.go).toHaveBeenLastCalledWith(categoryRoute("c1"));
  expect(onnavigate).toHaveBeenCalledTimes(2);
});

it("カテゴリを足して、その画面に移ったときも、選んだことを知らせる(狭い画面でサイドバーを閉じるため)", async () => {
  // 移った先の画面は描かない(選ぶのは移った先のため)
  allowFocusLoss();
  fakeCategories.add.mockImplementation((name: string) => category("new", name));
  const onnavigate = vi.fn();
  await render(Sidebar, { onnavigate });
  await addButton.click();
  await userEvent.keyboard("旅行{Enter}");
  expect(fakeRoute.go).toHaveBeenCalledWith(categoryRoute("new"));
  expect(onnavigate).toHaveBeenCalledOnce();
});

it("修飾キーを押しながらのときは、ブラウザに任せる(新しいウィンドウ・タブで開く等)", async () => {
  const onnavigate = vi.fn();
  await render(Sidebar, { onnavigate });
  // 新しいウィンドウを開かせないよう、ブラウザの動きは止める(止めたかではなく、切り替えなかったかを見る)。
  // クリックが Shift 付きで届いたかも覚える(Mac の Control は右クリックになり、クリックが届かないため Shift を使う)
  const clicks: boolean[] = [];
  // element() は Element として返るため、クリックの知らせ(MouseEvent)として受ける
  trash.element().addEventListener("click", (e) => {
    if (!(e instanceof MouseEvent)) throw new Error("Not a mouse click");
    clicks.push(e.shiftKey);
    e.preventDefault();
  });
  await trash.click({ modifiers: ["Shift"] });
  expect(clicks).toEqual([true]);
  expect(fakeRoute.go).not.toHaveBeenCalled();
  expect(onnavigate).not.toHaveBeenCalled();
});

describe("画面が古いとき", () => {
  it("カテゴリの追加・名前の変更・削除を止め、行を選んで移るのは止めない", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    fakeSyncStatus.outdated = true;
    await render(Sidebar, { onnavigate: () => {} });
    expect(isInert(addButton.element())).toBe(true);
    expect(isInert(actionsOf("買い物").element())).toBe(true);
    expect(isInert(page.getByRole("button", { name: "「買い物」を削除" }).element())).toBe(true);
    expect(isInert(all.element())).toBe(false);
    expect(isInert(shopping.element())).toBe(false);
    expect(isInert(trash.element())).toBe(false);
  });

  it("名前を変えている途中の入力欄は止めない(止めると選択が落ち、続きを書けないため)", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await render(Sidebar, { onnavigate: () => {} });
    await actionsOf("買い物").click();
    fakeSyncStatus.outdated = true;
    await expect.element(addButton).toBeInTheDocument();
    await vi.waitFor(() => expect(isInert(addButton.element())).toBe(true));
    await expect.element(nameInput).toHaveFocus();
    expect(isInert(nameInput.element())).toBe(false);
  });

  it("足すカテゴリの名前を書いている途中の入力欄も止めない(止めると選択が落ち、続きを書けないため)", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await render(Sidebar, { onnavigate: () => {} });
    await addButton.click();
    await nameInput.fill("買い");
    fakeSyncStatus.outdated = true;
    await vi.waitFor(() => expect(isInert(actionsOf("買い物").element())).toBe(true));
    await expect.element(nameInput).toHaveFocus();
    expect(isInert(nameInput.element())).toBe(false);
    expect(fakeCategories.add).not.toHaveBeenCalled();
  });

  it("古くなければ、カテゴリの追加・名前の変更・削除はできる", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await render(Sidebar, { onnavigate: () => {} });
    expect(isInert(addButton.element())).toBe(false);
    expect(isInert(actionsOf("買い物").element())).toBe(false);
  });
});

it("背景はページと同じ色にし、右の境界に、ほかの線と同じ色の線を引いて分ける", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  const nav = page.getByRole("navigation", { name: "メニュー" }).element();
  const style = getComputedStyle(nav);
  expect(style.backgroundColor).toBe(cssColor("var(--color-base-100)"));
  expect(style.borderRightWidth).toBe("1px");
  expect(style.borderRightColor).toBe(lineColor());
});

it("「カテゴリを追加」の文字は、ほかの行と同じ大きさ(押せる所のため、小さくしない)", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  expect(getComputedStyle(addButton.element()).fontSize).toBe(
    getComputedStyle(all.element()).fontSize,
  );
});

// Tab で選んだときと同じ見た目で選ぶ(focusVisible)。1つ前の要素から Tab で移る形は使えない
// (行の間に、閉じている確かめの画面(カテゴリの削除)のボタンがあり、選べないため)
function focusByKeyboard(element: Element) {
  (element as HTMLElement).focus({ focusVisible: true } as FocusOptions);
  expect(element.matches(":focus-visible")).toBe(true);
}

it.each(["light", "dark"])(
  "「カテゴリを追加」の文字は、そのまま・マウスを乗せた・Tab で選んだときとも、背景との比が4.5以上(%s のテーマ)",
  async (theme) => {
    // テーマは、テストの終わりに browser-setup.ts が戻す
    document.documentElement.dataset.theme = theme;
    await render(Sidebar, { onnavigate: () => {} });
    expect(await contrastWithBackground(addButton.element()), "at rest").toBeGreaterThanOrEqual(
      4.5,
    );
    await userEvent.hover(addButton);
    expect(await contrastWithBackground(addButton.element()), "hovered").toBeGreaterThanOrEqual(
      4.5,
    );
    await userEvent.hover(all);
    focusByKeyboard(addButton.element());
    expect(await contrastWithBackground(addButton.element()), "Tab").toBeGreaterThanOrEqual(4.5);
  },
);

// 線の形(色・太さ・内側)は app.css のテストで確かめている。ここでは、行がその決まりの形(一覧の項目の直下)にあること
it("行(全てのメモ・カテゴリ・カテゴリを追加・ゴミ箱)を Tab で選ぶと、線を出す", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  await render(Sidebar, { onnavigate: () => {} });
  for (const row of [all, shopping, addButton, page.getByRole("link", { name: "ゴミ箱" })]) {
    focusByKeyboard(row.element());
    expect(getComputedStyle(row.element()).outlineStyle, row.element().textContent!).toBe("solid");
  }
});

// 決めた幅(15rem)は、文字が2倍だと 480px になり、スマホの画面より広い
it.each([
  ["指で触る端末", emulateTouchScreen],
  ["マウスが主の端末", async () => {}],
])(
  "文字を2倍にした幅 320px の画面(%s)でも、カテゴリの行と2つのボタンが画面の中に収まる。ボタンは、行いっぱいの高さのまま、互いにも、リンクの真ん中にも重ならず、名前はボタンのすぐ手前まで使う",
  async (_, emulate) => {
    await emulate();
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 568 });
    // 名前の幅いっぱいに出て、切れる長さ
    const name = "買い物の袋に入れるもの";
    fakeCategories.list = [category("c1", name)];
    await render(Sidebar, { onnavigate: () => {} });
    const link = page.getByRole("link", { name }).element();
    const box = (element: Element) => element.getBoundingClientRect();
    const rename = box(actionsOf(name).element());
    const remove = box(page.getByRole("button", { name: `「${name}」を削除` }).element());
    for (const { right } of [box(link), remove]) expect(right).toBeLessThanOrEqual(innerWidth);
    const { x, y } = centerOf(link);
    expect(document.elementFromPoint(x, y)?.closest("a")).toBe(link);
    const gap = rename.left - box(link.querySelector("span")!).right;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(rename.width / 2);
    expect(overlaps(rename, remove)).toBe(false);
    // 狭めるのは幅だけで、押せる高さは行いっぱいのまま
    for (const { height } of [rename, remove]) expect(height).toBe(box(link).height);
  },
);

it("文字を2倍にした幅 320px のスマホの下の端で、名前を長すぎるものに変えても、知らせが画面の中に収まる", async () => {
  await emulateTouchScreen();
  await setBrowserTextSize(32);
  await setViewport({ width: 320, height: 568 });
  fakeCategories.list = Array.from({ length: 20 }, (_, i) => category(`c${i}`, `分類${i}`));
  await render(Sidebar, { onnavigate: () => {} });
  actionsOf("分類10").element().scrollIntoView({ block: "end" });
  await actionsOf("分類10").click();
  await nameInput.fill("あ".repeat(MAX_CATEGORY_NAME_LENGTH * 2));
  const alert = page.getByRole("alert");
  await expect.element(alert).toHaveTextContent("名前が長すぎます");
  // 文字数は、すぐ読む囲みの外に続く
  const notice = alert.element().parentElement!.getBoundingClientRect();
  expect(notice.bottom).toBeLessThanOrEqual(innerHeight);
});
