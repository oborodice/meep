import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Memo } from "#shared/memo";
import { memo } from "#shared/test/memo";
import { imageFile, nameOf, resized } from "../../../test/images";
import { paste } from "../../../test/paste";
import { resizeImage, type ResizedImage } from "../../images/resize";
import { quietPeriod } from "../../../test/wait";
import { fakeMemos, resetMemos } from "../../../test/fake-memos.svelte";
import { STEP } from "./IncrementalList.svelte";
import MemoList from "./MemoList.svelte";

// カードは本物を組み込み、メモの状態(読み終えたか・カードの操作の行き先)と、今の画面(本物は、テストを動かしている画面の URL を変えるため)を置き換える。
// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("../memos.svelte", async () => ({
  memos: (await import("../../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../../nav/route.svelte", async () => ({
  route: (await import("../../../test/fake-route.svelte")).fakeRoute,
}));

// 画像を縮める処理。縮め終わるのを、テストから進める
vi.mock("../../images/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../images/resize")>()),
  resizeImage: vi.fn(),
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

it("読み終えるまでは、メモがなくても文言を出さない(読み込みの間に一瞬出ないように)。読み終えたら出す", async () => {
  fakeMemos.loaded = false;
  await show([]);
  await expect.element(page.getByRole("list")).not.toBeInTheDocument();
  await expect.element(empty).not.toBeInTheDocument();
  fakeMemos.loaded = true;
  await expect.element(empty).toBeVisible();
});

it("サーバのメモを受け取り終えるまでは、メモがなくても文言を出さない(メモが消えたと思われないように)。受け取り終えたら出す", async () => {
  fakeMemos.received = false;
  await show([]);
  await expect.element(empty).not.toBeInTheDocument();
  fakeMemos.received = true;
  await expect.element(empty).toBeVisible();
});

it("渡すメモが変わったら、並びも変わる", async () => {
  const { rerender } = await show([memo("a", "メモA")]);
  await expect.element(cards).toHaveValue("メモA");
  await rerender({ list: [memo("b", "メモB"), memo("a", "メモA")] });
  await expect.element(cards.nth(0)).toHaveValue("メモB");
  await rerender({ list: [] });
  await expect.element(empty).toBeVisible();
});

// 数行のメモの本文(短いと、出した分が画面とその先に足りず、スクロールしなくても続きを足すため)
const body = Array(8).fill("行").join("\n");

// 下までスクロールしたら次を足すことは、IncrementalList のテストで確かめている
it(`カードは少しずつ描画する(最初は ${STEP} 件。少しずつ出す一覧に渡している)`, async () => {
  await show(Array.from({ length: STEP + 10 }, (_, i) => memo(`m${i}`, body)));
  const count = () => document.querySelectorAll("li").length;
  await expect.poll(count).toBe(STEP);
  await quietPeriod();
  expect(count()).toBe(STEP);
});

it("画像を縮めている途中に、メモを足して、描画する件数から押し出されたカードにも、縮め終えたら画像を付ける", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValueOnce(promise);
  const list = Array.from({ length: STEP }, (_, i) => memo(`m${i}`, body));
  fakeMemos.list = list;
  const { rerender } = await show(list);
  const last = cards.nth(STEP - 1).element();
  paste(last, [imageFile("a")]);
  await expect.poll(() => resizeImage).toHaveBeenCalledOnce();

  fakeMemos.list = [memo("new", "足したメモ"), ...list];
  // 描画する件数は増えないため、押し出される
  await rerender({ list: fakeMemos.list });
  expect(last.isConnected).toBe(false);
  finish(resized("a"));
  await expect.poll(() => fakeMemos.addImages).toHaveBeenCalledOnce();
  const [id, images] = fakeMemos.addImages.mock.lastCall!;
  expect(id).toBe(`m${STEP - 1}`);
  expect(await Promise.all(images.map(nameOf))).toEqual(["a"]);
});

// どれを選ぶかの決まりは、card-list-focus のテストで確かめている
it("書いているカードが、ほかの端末・タブで消されたら、隣のカードの行を選び、打ち続けたキーで隣のメモを変えない", async () => {
  const { rerender } = await show([memo("a", "メモA"), memo("b", "メモB")]);
  await cards.nth(0).click();
  await rerender({ list: [memo("b", "メモB")] });
  const row = page.getByRole("listitem");
  await expect.element(row).toHaveFocus();
  await userEvent.keyboard("abc {Enter}{Backspace}{Delete}");
  await expect.element(cards).toHaveValue("メモB");
  expect(fakeMemos.updateBody).not.toHaveBeenCalled();
  await expect.element(row).toHaveFocus();
});

it("ほかの端末・タブからメモが届いても、選んでいるカードは動かない", async () => {
  const many = Array.from({ length: 30 }, (_, i) => memo(`m${i}`, `メモ${i}`));
  const { rerender } = await show(many);
  onTestFinished(() => window.scrollTo(0, 0));
  await cards.nth(1).click();
  const card = cards.nth(1).element();
  const { top } = card.getBoundingClientRect();
  fakeMemos.arrivals++;
  await rerender({ list: [memo("new", "届いたメモ"), ...many] });
  expect(card.getBoundingClientRect().top).toBeCloseTo(top, 0);
});
