import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memo } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { STEP } from "./IncrementalList.svelte";
import TrashList from "./TrashList.svelte";
import { scrollToBottom } from "../../test/scroll";

// メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

const cards = page.getByRole("textbox", { name: "メモ" });
const note = page.getByText("30日経過すると自動で完全に削除されます。");
const empty = page.getByText("ゴミ箱は空です。");
// 確かめの画面は、名前(読み上げで最初に読まれる言葉)で探す
const dialog = page.getByRole("dialog", { name: "完全に削除します。復元できません。" });
const confirmButton = dialog.getByRole("button", { name: "完全に削除" });
const cancelButton = dialog.getByRole("button", { name: "キャンセル" });

function trashed(id: string) {
  return memo(id, `メモ${id}`, { trashedAt: 1 });
}

// そのメモのカードの「完全に削除」を押す
async function askToDelete(index: number) {
  await userEvent.click(page.getByRole("button", { name: "完全削除" }).nth(index));
}

beforeEach(() => {
  resetMemos();
  fakeMemos.deleteForever.mockClear();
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

describe("完全に削除の確かめ", () => {
  beforeEach(async () => {
    fakeMemos.trashed = [trashed("b"), trashed("a")];
    await render(TrashList);
  });

  it("押したら、確かめる画面を出し、「キャンセル」を選んだ状態にする(うっかり消さないように)", async () => {
    await expect.element(dialog).not.toBeInTheDocument();
    await askToDelete(1);
    await expect.element(dialog).toBeVisible();
    await expect.element(cancelButton).toHaveFocus();
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
  });

  it("確かめたら、押したカードのメモを完全に削除し、閉じる", async () => {
    await askToDelete(1);
    await userEvent.click(confirmButton);
    expect(fakeMemos.deleteForever).toHaveBeenCalledExactlyOnceWith("a");
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it.each([
    ["「キャンセル」", () => userEvent.click(cancelButton)],
    ["Esc", () => userEvent.keyboard("{Escape}")],
    // 確かめの枠の外(画面の左上の端)を押す
    ["外側を押す", () => dialog.click({ position: { x: 5, y: 5 } })],
  ])("%sで、消さずに閉じる", async (_, cancel) => {
    await askToDelete(0);
    await cancel();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(fakeMemos.deleteForever).not.toHaveBeenCalled();
  });
});

it(`カードは少しずつ描画する(最初は ${STEP} 件。下までスクロールすると次を足す)`, async () => {
  fakeMemos.trashed = Array.from({ length: STEP + 10 }, (_, i) => trashed(`${i}`));
  await render(TrashList);
  const count = () => document.querySelectorAll("li").length;
  await expect.poll(count).toBe(STEP);
  scrollToBottom();
  await expect.poll(count).toBe(STEP + 10);
});
