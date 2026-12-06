import { beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { memo } from "#shared/test/memo";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { ALL } from "../nav/routes";
import CategoryPage from "./CategoryPage.svelte";

// 中の部品(書く欄・カード)は本物を組み込み、それが読み込むアプリの部分を置き換える。
// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../nav/route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const heading = page.getByRole("heading", { level: 2 });
const memoInput = page.getByRole("textbox", { name: "メモを入力" });
const memoCards = page.getByRole("textbox", { name: "メモ", exact: true });
const empty = page.getByText("このカテゴリにメモはありません。上の欄に書くと、ここに入ります");

beforeEach(() => {
  resetRoute();
  resetMemos();
  resetCategories();
  fakeCategories.list = [category("c1", "買い物")];
});

it("カテゴリの名前を見出しに出し、書く欄と、そのカテゴリのメモ(ほかのカテゴリ・未分類は出さない)を並べる", async () => {
  fakeMemos.list = [
    memo("a", "買い物のメモ", { categoryId: "c1" }),
    memo("b", "仕事のメモ", { categoryId: "c2" }),
    memo("c", "未分類のメモ"),
  ];
  await render(CategoryPage, { id: "c1" });
  await expect.element(heading).toHaveTextContent("買い物");
  await expect.element(memoInput).toBeInTheDocument();
  await expect.element(memoCards).toHaveValue("買い物のメモ");
  await expect.element(empty).not.toBeInTheDocument();
});

it("書いたメモは、このカテゴリに入れる", async () => {
  await render(CategoryPage, { id: "c1" });
  await memoInput.fill("本文");
  await page.getByRole("button", { name: "追加" }).click();
  expect(fakeMemos.add).toHaveBeenCalledExactlyOnceWith("本文", "c1");
});

it("長い名前も、見出しでは折り返して全体を出す(画面の幅からはみ出さない)", async () => {
  const long = "とても長いカテゴリの名前".repeat(4);
  fakeCategories.list = [category("c1", long)];
  await render(CategoryPage, { id: "c1" });
  await expect.element(heading).toHaveTextContent(long);
  const element = heading.element();
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
});

it("メモがなければ、書くとここに入ると伝える", async () => {
  await render(CategoryPage, { id: "c1" });
  await expect.element(empty).toBeVisible();
});

it("メモを読み終えるまでは、メモがないと伝えない", async () => {
  fakeMemos.loaded = false;
  await render(CategoryPage, { id: "c1" });
  await expect.element(memoInput).toBeInTheDocument();
  await expect.element(empty).not.toBeInTheDocument();
});

it("ないカテゴリなら、すべてのメモに移る(URL も置き換える)", async () => {
  await render(CategoryPage, { id: "none" });
  await expect.poll(() => fakeRoute.replace.mock.calls).toEqual([[ALL]]);
  await expect.element(memoInput).not.toBeInTheDocument();
});

it("カテゴリを読み終えるまでは、ないカテゴリでも移らない(読み終えてから決める)", async () => {
  fakeCategories.loaded = false;
  await render(CategoryPage, { id: "c1-not-yet" });
  await expect.element(memoInput).not.toBeInTheDocument();
  expect(fakeRoute.replace).not.toHaveBeenCalled();
  fakeCategories.list = [category("c1-not-yet", "後から読めた")];
  fakeCategories.loaded = true;
  await expect.element(heading).toHaveTextContent("後から読めた");
  expect(fakeRoute.replace).not.toHaveBeenCalled();
});

it("開いている間にカテゴリが消されたら、すべてのメモに移る", async () => {
  await render(CategoryPage, { id: "c1" });
  await expect.element(heading).toBeInTheDocument();
  fakeCategories.list = [];
  await expect.poll(() => fakeRoute.replace.mock.calls).toEqual([[ALL]]);
});
