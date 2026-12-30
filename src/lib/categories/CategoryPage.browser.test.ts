import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { memo } from "#shared/test/memo";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { resetDrafts } from "../../test/fake-drafts.svelte";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { ALL, categoryRoute } from "../nav/routes";
import { takeFormFocus, takeMoved } from "./deleted-elsewhere";
import { quietPeriod } from "../../test/wait";
import { allowFocusLoss } from "../../test/focus-guard";
import { focusStandIn } from "../../test/stand-in";
import CategoryPage from "./CategoryPage.svelte";

// 中の部品(書く欄・カード)は本物を組み込み、それが読み込むアプリの部分を置き換える。
// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("../memos/drafts.svelte", async () => ({
  drafts: (await import("../../test/fake-drafts.svelte")).fakeDrafts,
}));
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../nav/route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const memoInput = page.getByRole("textbox", { name: "メモを入力" });
const memoCards = page.getByRole("textbox", { name: "メモ", exact: true });
const empty = page.getByText(
  "このカテゴリにメモはありません。上の欄から追加すると、ここに入ります。",
);

beforeEach(() => {
  resetRoute();
  resetMemos();
  resetDrafts();
  resetCategories();
  fakeCategories.list = [category("c1", "買い物")];
  takeFormFocus();
  takeMoved();
});

it("書く欄と、そのカテゴリのメモ(ほかのカテゴリ・未分類は出さない)を並べる(名前は上の列に出すため、見出しは出さない)", async () => {
  fakeMemos.list = [
    memo("a", "買い物のメモ", { categoryId: "c1" }),
    memo("b", "仕事のメモ", { categoryId: "c2" }),
    memo("c", "未分類のメモ"),
  ];
  await render(CategoryPage, { id: "c1" });
  await expect.element(memoInput).toBeInTheDocument();
  await expect.element(page.getByRole("heading")).not.toBeInTheDocument();
  await expect.element(memoCards).toHaveValue("買い物のメモ");
  await expect.element(empty).not.toBeInTheDocument();
});

it("書いたメモは、このカテゴリに入れる", async () => {
  await render(CategoryPage, { id: "c1" });
  await memoInput.fill("本文");
  await page.getByRole("button", { name: "追加" }).click();
  expect(fakeMemos.add).toHaveBeenCalledExactlyOnceWith("本文", "c1", [], {
    onUnsaved: expect.any(Function),
    id: expect.any(String),
  });
});

it("メモがなければ、書くとここに入ると伝える", async () => {
  await render(CategoryPage, { id: "c1" });
  await expect.element(empty).toBeVisible();
});

it("ないカテゴリなら、全てのメモに移る(URL も置き換える)", async () => {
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
  await expect.element(memoInput).toBeInTheDocument();
  expect(fakeRoute.replace).not.toHaveBeenCalled();
});

describe("新しい端末で、サーバから受け取る前(ほかの端末で作ったカテゴリが、まだ届いていないかもしれない)", () => {
  beforeEach(() => {
    fakeCategories.received = false;
  });

  it("ないカテゴリでも移らず、受け取って届いたら、そのカテゴリを出す", async () => {
    await render(CategoryPage, { id: "c2" });
    await expect.element(memoInput).not.toBeInTheDocument();
    await quietPeriod();
    expect(fakeRoute.replace).not.toHaveBeenCalled();
    fakeCategories.list = [category("c2", "ほかの端末で作った")];
    fakeCategories.received = true;
    await expect.element(memoInput).toBeInTheDocument();
    expect(fakeRoute.replace).not.toHaveBeenCalled();
  });

  it("受け取っても届かなければ、全てのメモに移る", async () => {
    await render(CategoryPage, { id: "none" });
    await quietPeriod();
    expect(fakeRoute.replace).not.toHaveBeenCalled();
    fakeCategories.received = true;
    await expect.poll(() => fakeRoute.replace.mock.calls).toEqual([[ALL]]);
  });
});

it("開いている間にカテゴリが消されたら、全てのメモに移る", async () => {
  await render(CategoryPage, { id: "c1" });
  await expect.element(memoInput).toBeInTheDocument();
  fakeCategories.list = [];
  await expect.poll(() => fakeRoute.replace.mock.calls).toEqual([[ALL]]);
});

// 何を渡すか・受け取った書く欄の動きは、MemoForm のテストで確かめている
describe("開いている間にほかで消されたら、移った先に伝える", () => {
  beforeEach(() => {
    fakeRoute.current = categoryRoute("c1");
  });

  it("書いている途中で選んでいた所を渡し、移った訳を読むよう伝える", async () => {
    // 選んでいる書く欄ごと消すため(移った先の書く欄が選び直す)
    allowFocusLoss();
    await render(CategoryPage, { id: "c1" });
    await memoInput.fill("書きかけ");
    (memoInput.element() as HTMLTextAreaElement).setSelectionRange(1, 3, "backward");
    fakeCategories.list = [];
    await expect.element(memoInput).not.toBeInTheDocument();
    expect(takeFormFocus()).toEqual({
      selectionStart: 1,
      selectionEnd: 3,
      selectionDirection: "backward",
    });
    expect(takeMoved()).toBe(true);
  });

  it("書いている途中でなくても、移った訳を読むよう伝える(勝手に移るため)", async () => {
    await render(CategoryPage, { id: "c1" });
    await expect.element(memoInput).toBeInTheDocument();
    fakeCategories.list = [];
    await expect.element(memoInput).not.toBeInTheDocument();
    expect(takeFormFocus()).toBeUndefined();
    expect(takeMoved()).toBe(true);
  });

  it("自分で消して、もう全てのメモに移っていたら、伝えない", async () => {
    await render(CategoryPage, { id: "c1" });
    await memoInput.fill("書きかけ");
    // 自分で消すのは、サイドバーの確かめの画面から。選んでいる所は書く欄の外にある
    focusStandIn();
    fakeRoute.current = ALL;
    fakeCategories.list = [];
    await expect.element(memoInput).not.toBeInTheDocument();
    expect(takeFormFocus()).toBeUndefined();
    expect(takeMoved()).toBe(false);
  });
});

it("ないカテゴリを開いたときは、移った訳を読むよう伝えない(消されたのを見ていたのではないため)", async () => {
  await render(CategoryPage, { id: "none" });
  await expect.poll(() => fakeRoute.replace.mock.calls).toEqual([[ALL]]);
  expect(takeMoved()).toBe(false);
});

it("中身を選んでいる間に消されたら、見出しを選ぶ(選択がページの頭に落ちないように)", async () => {
  const heading = document.body.appendChild(document.createElement("h1"));
  heading.tabIndex = -1;
  const main = document.body.appendChild(document.createElement("main"));
  onTestFinished(() => {
    heading.remove();
    main.remove();
  });
  await render(CategoryPage, { target: main, props: { id: "c1" } });
  (memoInput.element() as HTMLElement).focus();
  fakeCategories.list = [];
  await expect.element(memoInput).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement).toBe(heading);
});

it.each([
  ["中身の外(サイドバーのリンク等)を選んでいる", true],
  ["どこも選んでいない", false],
])("%s間に消されたら、選択はそのまま", async (_, focusLink) => {
  const heading = document.body.appendChild(document.createElement("h1"));
  heading.tabIndex = -1;
  const link = document.body.appendChild(document.createElement("a"));
  link.href = "#";
  const main = document.body.appendChild(document.createElement("main"));
  onTestFinished(() => {
    heading.remove();
    link.remove();
    main.remove();
  });
  await render(CategoryPage, { target: main, props: { id: "c1" } });
  if (focusLink) link.focus();
  else (document.activeElement as HTMLElement | null)?.blur();
  const before = document.activeElement;
  fakeCategories.list = [];
  await expect.element(memoInput).not.toBeInTheDocument();
  await quietPeriod();
  expect(document.activeElement).toBe(before);
});
