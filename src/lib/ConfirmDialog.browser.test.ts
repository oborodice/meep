import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ConfirmDialog from "./ConfirmDialog.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../test/fake-sync-status.svelte";

// 画面が古いか
vi.mock("./sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

beforeEach(resetSyncStatus);

// 確かめの画面は、名前(読み上げで最初に読まれる言葉 = 確かめる文言)で探す
const dialog = page.getByRole("dialog", { name: "削除します。元に戻せません。" });
const confirmButton = dialog.getByRole("button", { name: "消す" });
const cancelButton = dialog.getByRole("button", { name: "キャンセル" });

const onconfirm = vi.fn();

// 描いて、開く
async function open(message = "削除します。元に戻せません。") {
  const result = await render(ConfirmDialog, { message, confirmLabel: "消す", onconfirm });
  result.component.open();
  return result;
}

it("開くまでは出さない", async () => {
  await render(ConfirmDialog, {
    message: "削除します。元に戻せません。",
    confirmLabel: "消す",
    onconfirm,
  });
  await expect.element(dialog).not.toBeInTheDocument();
});

it("開くと、文言を画面の名前にして出し、「キャンセル」を選んだ状態にする(うっかり進めないように)", async () => {
  await open();
  await expect.element(dialog).toBeVisible();
  await expect.element(cancelButton).toHaveFocus();
  expect(onconfirm).not.toHaveBeenCalled();
});

it("進めるボタンで、処理を1回呼んで閉じる", async () => {
  await open();
  await confirmButton.click();
  expect(onconfirm).toHaveBeenCalledOnce();
  await expect.element(dialog).not.toBeInTheDocument();
});

it.each([
  ["「キャンセル」", () => cancelButton.click()],
  ["Esc", () => userEvent.keyboard("{Escape}")],
  // 確かめの枠の外(画面の左上の端)を押す
  ["外側を押す", () => dialog.click({ position: { x: 5, y: 5 } })],
])("%sで、処理を呼ばずに閉じる", async (_, cancel) => {
  await open();
  await cancel();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(onconfirm).not.toHaveBeenCalled();
});

it("外側を押して閉じるためのボタンは、読み上げにも出さない(キャンセル・Esc で閉じられるため)", async () => {
  await open();
  await expect.element(cancelButton).toBeVisible();
  await expect.element(dialog.getByRole("button", { name: "閉じる" })).not.toBeInTheDocument();
});

it("文言が変わったら、出している文言も変える", async () => {
  const { rerender } = await open();
  await rerender({ message: "別の文言" });
  await expect.element(page.getByRole("dialog", { name: "別の文言" })).toBeVisible();
});

it("区切りのない長い文言も折り返す(画面の幅からはみ出さない)", async () => {
  // 日本語はどこでも折り返せるため、区切りのない英字で確かめる
  const long = "a".repeat(200);
  await open(long);
  const text = page.getByText(long).element();
  expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
});

it("画面が古くなったら閉じ、開いたボタンを選び直す(開いた所ごと止まり、押せなくなるため)", async () => {
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  await open();
  fakeSyncStatus.outdated = true;
  await expect.element(dialog).not.toBeInTheDocument();
  expect(document.activeElement).toBe(opener);
  opener.remove();
});

it("古いまま描いて開いても、出す(サインアウトの確かめは、止めない所から開くため)", async () => {
  fakeSyncStatus.outdated = true;
  await open();
  await expect.element(dialog).toBeVisible();
});
