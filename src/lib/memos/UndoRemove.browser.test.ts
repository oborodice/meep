import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Memo } from "#shared/memo";
import { fakeMemos } from "../../test/fake-memos.svelte";
import UndoRemove from "./UndoRemove.svelte";

// メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeMemos はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

const notice = page.getByRole("status");

function memo(id: string): Memo {
  return { id, body: "本文", createdAt: 1, updatedAt: 1 };
}

beforeEach(() => {
  fakeMemos.removed = null;
});

it("消した直後に出し、取り消せなくなったら消す", async () => {
  await render(UndoRemove);
  fakeMemos.removed = memo("a");
  await expect.element(notice).toHaveTextContent("メモを削除しました 元に戻す");
  fakeMemos.removed = null;
  await expect.element(notice).not.toBeInTheDocument();
});

it("「元に戻す」を押したら、消したメモを戻す", async () => {
  fakeMemos.removed = memo("a");
  await render(UndoRemove);
  await userEvent.click(page.getByRole("button", { name: "元に戻す" }));
  expect(fakeMemos.undoRemove).toHaveBeenCalledOnce();
});

it("続けて消したら、出し直す(新しく消したことが分かるように)", async () => {
  fakeMemos.removed = memo("a");
  await render(UndoRemove);
  const first = notice.element();
  fakeMemos.removed = memo("b");
  await expect.poll(() => notice.element()).not.toBe(first);
});
