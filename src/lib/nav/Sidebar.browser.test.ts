import { beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import Sidebar from "./Sidebar.svelte";

// 本物は URL を書き換えるため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const all = page.getByRole("link", { name: "すべてのメモ" });
const trash = page.getByRole("link", { name: "ゴミ箱" });

beforeEach(() => {
  resetRoute();
  fakeRoute.go.mockClear();
});

it("すべてのメモとゴミ箱へのリンクを、それぞれのパスで並べる", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(all).toHaveAttribute("href", "/");
  await expect.element(trash).toHaveAttribute("href", "/trash");
});

it("すべてのメモの次に、ゴミ箱を並べる", async () => {
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(page.getByRole("link").nth(0)).toHaveTextContent("すべてのメモ");
  await expect.element(page.getByRole("link").nth(1)).toHaveTextContent("ゴミ箱");
});

it("今の画面のリンクに、今の画面だと印を付ける", async () => {
  fakeRoute.current = "trash";
  await render(Sidebar, { onnavigate: () => {} });
  await expect.element(trash).toHaveAttribute("aria-current", "page");
  await expect.element(all).not.toHaveAttribute("aria-current");
  fakeRoute.current = "all";
  await expect.element(all).toHaveAttribute("aria-current", "page");
});

it("押したら、ページを読み込み直さずに画面を切り替え、選んだことを知らせる", async () => {
  const onnavigate = vi.fn();
  await render(Sidebar, { onnavigate });
  await trash.click();
  expect(fakeRoute.go).toHaveBeenCalledWith("trash");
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
