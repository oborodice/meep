import { describe, expect, it, vi } from "vitest";
import { NOTICE_SHOWN_MS, ShownFor } from "./shown-for.svelte";
import { openDialog } from "../test/open-dialog";
import { regionInPlace } from "../test/region-in-place";
import { queuedDone } from "../test/wait";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";

describe("読み上げに出るときに出す(showWhenReadable)", () => {
  it("dialog が開いていなければ、すぐ出す", () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    notice.showWhenReadable(undefined);
    expect(notice.shown).toBe(true);
    vi.advanceTimersByTime(NOTICE_SHOWN_MS);
    expect(notice.shown).toBe(false);
  });

  it("dialog が開いていたら、閉じてから出し、消すまでの時間もそこから数える", async () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable(undefined);
    vi.advanceTimersByTime(NOTICE_SHOWN_MS);
    expect(notice.shown).toBe(false);
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(true);
    vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1);
    expect(notice.shown).toBe(true);
    vi.advanceTimersByTime(1);
    expect(notice.shown).toBe(false);
  });

  it("前に出したものが残っていたら、待つ間は消す(閉じたときに、新しく入った文として読まれるように)", async () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    notice.show();
    const dialog = openDialog();
    notice.showWhenReadable(undefined);
    expect(notice.shown).toBe(false);
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(true);
  });

  it("待つ間に消したら、閉じても出さない", async () => {
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable(undefined);
    notice.hide();
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(false);
  });

  it("待つ間に続けて出しても、消した後に残らない", async () => {
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable(undefined);
    notice.showWhenReadable(undefined);
    notice.hide();
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(false);
  });

  it("待つ間に、待たずに出したら、閉じても出し直さない", async () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable(undefined);
    notice.show();
    vi.advanceTimersByTime(NOTICE_SHOWN_MS);
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(false);
  });

  it("囲みを置いた所が止まっていたら、また使えるようになってから出す", async () => {
    const notice = new ShownFor();
    const { place, region } = regionInPlace();
    place.inert = true;
    notice.showWhenReadable(region);
    expect(notice.shown).toBe(false);
    place.inert = false;
    await queuedDone();
    expect(notice.shown).toBe(true);
    notice.hide();
  });

  it("dialog が閉じると同時に、囲みを置いた所が止まったら、また使えるようになってから出す(サインイン画面に切り替わった)", async () => {
    const notice = new ShownFor();
    const { place, region } = regionInPlace();
    const dialog = openDialog();
    notice.showWhenReadable(region);
    dialog.close();
    place.inert = true;
    await queuedDone();
    expect(notice.shown).toBe(false);
    place.inert = false;
    await queuedDone();
    expect(notice.shown).toBe(true);
    notice.hide();
  });
});
