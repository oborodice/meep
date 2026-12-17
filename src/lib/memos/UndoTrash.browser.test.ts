import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import UndoTrash from "./UndoTrash.svelte";

// メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeMemos はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

const notice = page.getByRole("status");

beforeEach(() => {
  resetMemos();
});

it("ゴミ箱に入れた直後に出し、取り消しの時間が過ぎたら消す", async () => {
  await render(UndoTrash);
  fakeMemos.justTrashed = "a";
  await expect.element(notice).toHaveTextContent("ゴミ箱に移動しました。 元に戻す");
  fakeMemos.justTrashed = null;
  await expect.element(notice).toBeEmptyDOMElement();
});

it("「元に戻す」を押したら、ゴミ箱から戻す", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await userEvent.click(page.getByRole("button", { name: "元に戻す" }));
  expect(fakeMemos.undoTrash).toHaveBeenCalledOnce();
});

it("続けて入れたら、出し直す(新しく入れたことが分かるように)", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  const first = notice.element().firstElementChild;
  fakeMemos.justTrashed = "b";
  await expect.poll(() => notice.element().firstElementChild).not.toBe(first);
});
