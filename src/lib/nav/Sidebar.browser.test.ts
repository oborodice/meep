import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { contrastWithBackground } from "../../test/color";
import { isOneLine } from "../../test/one-line";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { resetMemos } from "../../test/fake-memos.svelte";
import { emulateTouchScreen } from "../../test/touch";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { ALL, TRASH, categoryRoute } from "./routes";
import Sidebar from "./Sidebar.svelte";

// 本物は URL を書き換え、端末に保存するため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));
vi.mock("../categories/categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
// ログアウトのボタンが、端末のデータを消し、サーバーに伝えるため(中身は LogoutButton と logout のテストで確かめている)
vi.mock("../auth/logout", () => ({ logout: vi.fn() }));
// カテゴリの削除のボタンが、中のメモを数えるため
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

const all = page.getByRole("link", { name: "すべてのメモ" });
const trash = page.getByRole("link", { name: "ゴミ箱" });
const shopping = page.getByRole("link", { name: "買い物" });
const addButton = page.getByRole("button", { name: "カテゴリを追加" });
const nameInput = page.getByRole("textbox", { name: "カテゴリの名前" });

beforeEach(() => {
  resetRoute();
  resetCategories();
  resetMemos();
});

// カテゴリの行の、名前の変更のボタン(削除のボタンと並べて出し入れする)
function actionsOf(name: string) {
  return page.getByRole("button", { name: `「${name}」の名前を変更` });
}

// 見えているか(ボタンは、出さない間も押せる場所に置き、包む要素ごと透明にしている)。
// 透明さは子に受け継がれた値として出ないため、ボタンから上へたどって掛け合わせる
function isShown(name: string): boolean {
  let opacity = 1;
  for (let el: Element | null = actionsOf(name).element(); el; el = el.parentElement)
    opacity *= Number(getComputedStyle(el).opacity);
  return opacity > 0;
}

it("すべてのメモ・カテゴリ・ゴミ箱へのリンクを、それぞれのパスで並べる", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(all).toHaveAttribute("href", "/");
  await expect.element(shopping).toHaveAttribute("href", "/category/c1");
  await expect.element(trash).toHaveAttribute("href", "/trash");
});

it("上から、すべてのメモ → カテゴリ(並びどおり) → カテゴリを足すボタン → ゴミ箱 → ログアウトの順に並べる(足したカテゴリが出る所に、足すボタンを置く)", async () => {
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  await render(Sidebar, { onnavigate: () => {} });
  const items = page.getByRole("listitem");
  await expect.element(items.nth(0)).toHaveTextContent("すべてのメモ");
  // カテゴリの行は、ボタンと確かめの画面も中に持つため、リンクで確かめる
  await expect.element(items.nth(1).getByRole("link")).toHaveTextContent("買い物");
  await expect.element(items.nth(2).getByRole("link")).toHaveTextContent("仕事");
  await expect
    .element(items.nth(3).getByRole("button", { name: "カテゴリを追加" }))
    .toBeInTheDocument();
  await expect.element(items.nth(4)).toHaveTextContent("ゴミ箱");
  // ログアウトの行は、確かめの画面も中に持つため、最初のボタンで確かめる
  await expect
    .element(items.nth(5).getByRole("button", { name: "ログアウト" }).first())
    .toBeInTheDocument();
  await expect.element(items).toHaveLength(6);
});

it("カテゴリがなくても、足すボタンを出す(最初のカテゴリを足せるように)", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(addButton).toBeVisible();
});

it("足すボタンは、文字は小さくても、行の高さはほかの行と同じにする(スマホで押しやすいように)", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  await render(Sidebar, { onnavigate: () => {} });
  const height = (element: Element) => element.getBoundingClientRect().height;
  // 測ると、カテゴリの行のほうが 1px 高かった(見た目では分からない違い)ため、1px まで許す
  expect(Math.abs(height(addButton.element()) - height(shopping.element()))).toBeLessThanOrEqual(1);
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

describe("カテゴリの名前の変更と削除のボタン", () => {
  beforeEach(() => {
    fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
    fakeRoute.current = categoryRoute("c1");
  });

  it("カテゴリの行にだけ置く(すべてのメモ・ゴミ箱には置かない)", async () => {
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
    // ゴミ箱の行(後ろにログアウトの行がある)
    await expect.element(items.nth(4).getByRole("button")).not.toBeInTheDocument();
  });

  it("今の画面の行にはいつも出し、ほかの行には、マウスを乗せたときだけ出す", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    expect(isShown("買い物")).toBe(true);
    expect(isShown("仕事")).toBe(false);
    await userEvent.hover(page.getByRole("link", { name: "仕事" }));
    await expect.poll(() => isShown("仕事")).toBe(true);
    await userEvent.hover(page.getByRole("link", { name: "すべてのメモ" }));
    await expect.poll(() => isShown("仕事")).toBe(false);
  });

  it("Tab で選んだときも出す(キーボードでも使えるように)", async () => {
    await render(Sidebar, { onnavigate: () => {} });
    actionsOf("仕事").element().focus();
    await expect.poll(() => isShown("仕事")).toBe(true);
  });

  it("マウスを乗せられない画面(スマホ)では、どの行にもいつも出す", async () => {
    await emulateTouchScreen();
    await render(Sidebar, { onnavigate: () => {} });
    await expect.poll(() => isShown("仕事")).toBe(true);
    expect(isShown("買い物")).toBe(true);
  });

  // 今の画面の行は背景が濃く、ほかの行は薄い。どちらの行でも、どの状態でも、アイコンが背景から見分けられる
  // (WCAG がアイコン等に求める 3:1 以上)。明るいテーマ・暗いテーマの両方で確かめる
  it.each(["light", "dark"])(
    "アイコンは背景にまぎれない(今の画面の行・ほかの行の、そのまま・マウスを乗せた・Tab で選んだとき。%s のテーマ)",
    async (theme) => {
      document.documentElement.dataset.theme = theme;
      onTestFinished(() => {
        delete document.documentElement.dataset.theme;
      });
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
              await contrastWithBackground(button.element()),
              `${name} そのまま`,
            ).toBeGreaterThanOrEqual(3);
        for (const button of buttons) {
          await userEvent.hover(button);
          expect(
            await contrastWithBackground(button.element()),
            `${name} マウス`,
          ).toBeGreaterThanOrEqual(3);
        }
        // マウスを外し、キーボードで1つ前の要素から Tab で移る(Tab で選んだときだけの見た目にするため)
        await userEvent.hover(all);
        for (const button of buttons) {
          const before = [...document.querySelectorAll("a, button")];
          (before[before.indexOf(button.element()) - 1] as HTMLElement).focus();
          await userEvent.keyboard("{Tab}");
          await expect.element(button).toHaveFocus();
          expect(
            await contrastWithBackground(button.element()),
            `${name} Tab`,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    },
  );

  it("長い名前は、ボタンの手前で切る(名前とボタンが重ならない)", async () => {
    const long = "とても長いカテゴリの名前".repeat(4);
    fakeCategories.list = [category("c1", long)];
    await render(Sidebar, { onnavigate: () => {} });
    const name = page.getByRole("link", { name: long }).element().querySelector("span")!;
    expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(
      actionsOf(long).element().getBoundingClientRect().left,
    );
  });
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
