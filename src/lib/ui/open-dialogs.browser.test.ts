import { expect, it, vi } from "vitest";
import { dialogOpen, onDialogsClosed } from "./open-dialogs";
import { allowFocusLoss } from "../../test/focus-guard";
import { openDialog } from "../../test/open-dialog";
import { quietPeriod } from "../../test/wait";

it("dialog が開いている間だけ、開いていると答える", () => {
  expect(dialogOpen()).toBe(false);
  const dialog = openDialog();
  expect(dialogOpen()).toBe(true);
  dialog.close();
  expect(dialogOpen()).toBe(false);
});

it("最後の dialog が閉じたときに、1回だけ呼ぶ(開いたままのものがあれば待ち、その後の開け閉めでは呼ばない)", async () => {
  const run = vi.fn();
  const first = openDialog();
  const second = openDialog();
  onDialogsClosed(run);
  second.close();
  await quietPeriod();
  expect(run).not.toHaveBeenCalled();
  first.close();
  await expect.poll(() => run).toHaveBeenCalledOnce();
  first.showModal();
  first.close();
  await quietPeriod();
  expect(run).toHaveBeenCalledOnce();
});

it("閉じてすぐページから消えても呼ぶ(消える部品の確かめの画面)", async () => {
  const run = vi.fn();
  const dialog = openDialog();
  onDialogsClosed(run);
  dialog.close();
  dialog.remove();
  await expect.poll(() => run).toHaveBeenCalledOnce();
});

it("閉じずに、ページから消えても呼ぶ(戻るで画面が替わった・ほかの端末でカテゴリが消された等)", async () => {
  const run = vi.fn();
  const dialog = openDialog();
  onDialogsClosed(run);
  // 選んでいる所ごと消えると、選択がページの頭に落ちるため
  allowFocusLoss();
  dialog.remove();
  await expect.poll(() => run).toHaveBeenCalledOnce();
});

it("待つのをやめたら、閉じても呼ばない", async () => {
  const run = vi.fn();
  const dialog = openDialog();
  onDialogsClosed(run)();
  dialog.close();
  await quietPeriod();
  expect(run).not.toHaveBeenCalled();
});
