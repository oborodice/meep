import { beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Memo } from "#shared/memo";
import { memo } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { STEP } from "./IncrementalList.svelte";
import MemoList from "./MemoList.svelte";

// カードは本物を組み込み、メモの状態(読み終えたか・カードの操作の行き先)と、今の画面(本物は、テストを動かしている画面の URL を変えるため)を置き換える。
// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../nav/route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const cards = page.getByRole("textbox", { name: "メモ", exact: true });
const EMPTY = "メモはありません";
const empty = page.getByText(EMPTY);

function show(list: Memo[]) {
  return render(MemoList, { list, empty: EMPTY });
}

beforeEach(() => {
  resetMemos();
});

it("渡したメモを、渡した順にカードで並べ、文言は出さない", async () => {
  await show([memo("a", "メモA"), memo("b", "メモB")]);
  await expect.element(cards.nth(0)).toHaveValue("メモA");
  await expect.element(cards.nth(1)).toHaveValue("メモB");
  await expect.element(empty).not.toBeInTheDocument();
});

it("メモがなく、読み終えていれば、渡した文言を出す", async () => {
  await show([]);
  await expect.element(empty).toBeVisible();
  await expect.element(cards).not.toBeInTheDocument();
});

// いつ・何を出すかは、EmptyOrReceiving のテストで確かめている
it("サーバのメモを受け取り終えるまでは、並べたカードの上に、受け取っていることを伝える", async () => {
  fakeMemos.received = false;
  await show([memo("a", "メモA")]);
  const receiving = page.getByText("メモを受け取っています。");
  await expect.element(receiving).toBeVisible();
  const card = page.getByRole("list").element().getBoundingClientRect();
  expect(receiving.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(card.top);
});

it("受け取っていることを伝える文言を選んでいる間にメモが届いたら、受け取り終える前でも、最初のカードを選ぶ(選択がページの頭に落ちないように)", async () => {
  fakeMemos.received = false;
  const { rerender } = await show([]);
  page.getByText("メモを受け取っています。").element().closest("p")!.focus();
  await rerender({ list: [memo("a", "メモA")] });
  await expect.element(cards).toHaveFocus();
  fakeMemos.received = true;
  await expect.element(page.getByText("メモを受け取っています。")).not.toBeInTheDocument();
  await expect.element(cards).toHaveFocus();
});

it("渡すメモが変わったら、並びも変わる", async () => {
  const { rerender } = await show([memo("a", "メモA")]);
  await expect.element(cards).toHaveValue("メモA");
  await rerender({ list: [memo("b", "メモB"), memo("a", "メモA")] });
  await expect.element(cards.nth(0)).toHaveValue("メモB");
  await rerender({ list: [] });
  await expect.element(empty).toBeVisible();
});

// 下までスクロールしたら次を足すことは、IncrementalList のテストで確かめている
it(`カードは少しずつ描画する(最初は ${STEP} 件。少しずつ出す一覧に渡している)`, async () => {
  await show(Array.from({ length: STEP + 10 }, (_, i) => memo(`m${i}`, `メモ${i}`)));
  const count = () => document.querySelectorAll("li").length;
  await expect.poll(count).toBe(STEP);
});

// どれを選ぶかの決まりは、card-list-focus のテストで確かめている
it("選んでいるカードが、ほかの端末・タブで消されたら、隣のカードの本文を選ぶ", async () => {
  const { rerender } = await show([memo("a", "メモA"), memo("b", "メモB")]);
  await cards.nth(0).click();
  await rerender({ list: [memo("b", "メモB")] });
  await expect.element(cards.nth(0)).toHaveValue("メモB");
  await expect.element(cards.nth(0)).toHaveFocus();
});
