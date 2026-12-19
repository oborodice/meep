import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memo } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { STEP } from "./IncrementalList.svelte";
import TrashList from "./TrashList.svelte";

// メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

const cards = page.getByRole("textbox", { name: "メモ" });
const note = page.getByText("30日経過すると自動で完全に削除されます。");
const empty = page.getByText("ゴミ箱は空です。");

function trashed(id: string) {
  return memo(id, `メモ${id}`, { trashedAt: 1 });
}

beforeEach(() => {
  resetMemos();
});

describe("並び", () => {
  it("ゴミ箱のメモを、渡された順に並べ、30日で消えることを書く", async () => {
    fakeMemos.trashed = [trashed("b"), trashed("a")];
    await render(TrashList);
    await expect.element(cards.nth(0)).toHaveValue("メモb");
    await expect.element(cards.nth(1)).toHaveValue("メモa");
    await expect.element(note).toBeVisible();
    await expect.element(empty).not.toBeInTheDocument();
  });

  it("空なら、空だと伝える(30日の説明は出さない)", async () => {
    await render(TrashList);
    await expect.element(empty).toBeVisible();
    await expect.element(note).not.toBeInTheDocument();
  });

  it("端末から読み終えるまでは、空だと伝えない(読み込みの間に一瞬出ないように)", async () => {
    fakeMemos.loaded = false;
    await render(TrashList);
    await expect.element(empty).not.toBeInTheDocument();
    fakeMemos.loaded = true;
    await expect.element(empty).toBeVisible();
  });
});

// 下までスクロールしたら次を足すことは、IncrementalList のテストで確かめている
it(`カードは少しずつ描画する(最初は ${STEP} 件。少しずつ出す一覧に渡している)`, async () => {
  fakeMemos.trashed = Array.from({ length: STEP + 10 }, (_, i) => trashed(`${i}`));
  await render(TrashList);
  const count = () => document.querySelectorAll("li").length;
  await expect.poll(count).toBe(STEP);
});

// どれを選ぶかの決まりは、trash-focus のテストで確かめている
describe("ほかの端末・タブでゴミ箱が変わったとき", () => {
  it("選んでいるカードが消えたら、隣のカードの本文を選ぶ", async () => {
    fakeMemos.trashed = [trashed("a"), trashed("b")];
    await render(TrashList);
    await cards.nth(0).click();
    fakeMemos.trashed = [trashed("b")];
    await expect.element(cards.nth(0)).toHaveValue("メモb");
    await expect.element(cards.nth(0)).toHaveFocus();
  });

  it("空の文言を選んでいる間にメモが来たら、最初のカードの本文を選ぶ", async () => {
    await render(TrashList);
    await empty.click();
    fakeMemos.trashed = [trashed("a")];
    await expect.element(cards.nth(0)).toHaveFocus();
  });
});
