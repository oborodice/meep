import { describe, expect, it, vi } from "vitest";
import { onReadable, readable } from "./readable";
import { allowFocusLoss } from "../../test/focus-guard";
import { openDialog } from "../../test/open-dialog";
import { regionInPlace } from "../../test/region-in-place";
import { quietPeriod } from "../../test/wait";

describe("今、読み上げに出るか(readable)", () => {
  it("dialog が開いている間は、出ない", () => {
    expect(readable()).toBe(true);
    const dialog = openDialog();
    expect(readable()).toBe(false);
    dialog.close();
    expect(readable()).toBe(true);
  });

  it("囲みを置いた所が止まっている間は、出ない。止まっていない所の囲みは、出る", () => {
    const stopped = regionInPlace();
    const other = regionInPlace();
    stopped.place.inert = true;
    expect(readable(stopped.region)).toBe(false);
    expect(readable(other.region)).toBe(true);
    stopped.place.inert = false;
    expect(readable(stopped.region)).toBe(true);
  });
});

describe("出るようになったら呼ぶ(onReadable)", () => {
  it("最後の dialog が閉じたときに、1回だけ呼ぶ(開いたままのものがあれば待ち、その後の開け閉めでは呼ばない)", async () => {
    const run = vi.fn();
    const first = openDialog();
    const second = openDialog();
    onReadable(run);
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
    onReadable(run);
    dialog.close();
    dialog.remove();
    await expect.poll(() => run).toHaveBeenCalledOnce();
  });

  it("閉じずに、ページから消えても呼ぶ(戻るで画面が替わった・ほかの端末でカテゴリが消された等)", async () => {
    const run = vi.fn();
    const dialog = openDialog();
    onReadable(run);
    // 選んでいる所ごと消えると、選択がページの頭に落ちるため
    allowFocusLoss();
    dialog.remove();
    await expect.poll(() => run).toHaveBeenCalledOnce();
  });

  it("待つのをやめたら、閉じても呼ばない", async () => {
    const run = vi.fn();
    const dialog = openDialog();
    onReadable(run)();
    dialog.close();
    await quietPeriod();
    expect(run).not.toHaveBeenCalled();
  });

  it("囲みを置いた所が、また使えるようになったら、1回だけ呼ぶ", async () => {
    const run = vi.fn();
    const { place, region } = regionInPlace();
    place.inert = true;
    onReadable(run, region);
    await quietPeriod();
    expect(run).not.toHaveBeenCalled();
    place.inert = false;
    await expect.poll(() => run).toHaveBeenCalledOnce();
    place.inert = true;
    place.inert = false;
    await quietPeriod();
    expect(run).toHaveBeenCalledOnce();
  });

  it("dialog が閉じても、囲みを置いた所が止まっていれば、使えるようになるまで待つ(サインイン画面に切り替わった)", async () => {
    const run = vi.fn();
    const { place, region } = regionInPlace();
    const dialog = openDialog();
    onReadable(run, region);
    dialog.close();
    place.inert = true;
    await quietPeriod();
    expect(run).not.toHaveBeenCalled();
    place.inert = false;
    await expect.poll(() => run).toHaveBeenCalledOnce();
  });
});
