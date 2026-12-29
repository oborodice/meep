import { describe, expect, it, vi } from "vitest";
import { NOTICE_SHOWN_MS, ShownFor } from "./shown-for.svelte";
import { openDialog } from "../test/open-dialog";
import { queuedDone } from "../test/wait";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";

describe("読み上げに出るときに出す(showWhenReadable)", () => {
  it("dialog が開いていなければ、すぐ出す", () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    notice.showWhenReadable();
    expect(notice.shown).toBe(true);
    vi.advanceTimersByTime(NOTICE_SHOWN_MS);
    expect(notice.shown).toBe(false);
  });

  it("dialog が開いていたら、閉じてから出し、消すまでの時間もそこから数える", async () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable();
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
    notice.showWhenReadable();
    expect(notice.shown).toBe(false);
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(true);
  });

  it("待つ間に消したら、閉じても出さない", async () => {
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable();
    notice.hide();
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(false);
  });

  it("待つ間に続けて出しても、消した後に残らない", async () => {
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable();
    notice.showWhenReadable();
    notice.hide();
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(false);
  });

  it("待つ間に、待たずに出したら、閉じても出し直さない", async () => {
    useFakeTimeouts();
    const notice = new ShownFor();
    const dialog = openDialog();
    notice.showWhenReadable();
    notice.show();
    vi.advanceTimersByTime(NOTICE_SHOWN_MS);
    dialog.close();
    await queuedDone();
    expect(notice.shown).toBe(false);
  });
});
