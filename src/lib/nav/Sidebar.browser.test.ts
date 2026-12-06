import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { isOneLine } from "../../test/one-line";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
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

const all = page.getByRole("link", { name: "すべてのメモ" });
const trash = page.getByRole("link", { name: "ゴミ箱" });
const shopping = page.getByRole("link", { name: "買い物" });
const addButton = page.getByRole("button", { name: "カテゴリを追加" });
const nameInput = page.getByRole("textbox", { name: "カテゴリの名前" });

beforeEach(() => {
  resetRoute();
  resetCategories();
});

it("すべてのメモ・カテゴリ・ゴミ箱へのリンクを、それぞれのパスで並べる", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(all).toHaveAttribute("href", "/");
  await expect.element(shopping).toHaveAttribute("href", "/category/c1");
  await expect.element(trash).toHaveAttribute("href", "/trash");
});

it("上から、すべてのメモ → カテゴリ(並びどおり) → カテゴリを足すボタン → ゴミ箱の順に並べる(足したカテゴリが出る所に、足すボタンを置く)", async () => {
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  await render(Sidebar, { onnavigate: () => {} });
  const items = page.getByRole("listitem");
  await expect.element(items.nth(0)).toHaveTextContent("すべてのメモ");
  await expect.element(items.nth(1)).toHaveTextContent("買い物");
  await expect.element(items.nth(2)).toHaveTextContent("仕事");
  await expect
    .element(items.nth(3).getByRole("button", { name: "カテゴリを追加" }))
    .toBeInTheDocument();
  await expect.element(items.nth(4)).toHaveTextContent("ゴミ箱");
  await expect.element(items).toHaveLength(5);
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
