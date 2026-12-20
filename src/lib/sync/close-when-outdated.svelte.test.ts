import { flushSync } from "svelte";
import { afterEach, expect, it, vi } from "vitest";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { closeWhenOutdated } from "./close-when-outdated.svelte";

vi.mock("./sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

let cleanup = () => {};
afterEach(() => {
  cleanup();
  resetSyncStatus();
});

function watchDialog(dialog: () => HTMLDialogElement | undefined) {
  cleanup = $effect.root(() => closeWhenOutdated(dialog));
  flushSync();
}

function fakeDialog() {
  const close = vi.fn();
  return { dialog: { close } as unknown as HTMLDialogElement, close };
}

it("画面が古くなったら閉じる", () => {
  const { dialog, close } = fakeDialog();
  watchDialog(() => dialog);
  expect(close).not.toHaveBeenCalled();
  fakeSyncStatus.outdated = true;
  flushSync();
  expect(close).toHaveBeenCalledOnce();
});

it("始めから古ければ、すぐ閉じる", () => {
  fakeSyncStatus.outdated = true;
  const { dialog, close } = fakeDialog();
  watchDialog(() => dialog);
  expect(close).toHaveBeenCalledOnce();
});

it("dialog がまだなくても投げない", () => {
  fakeSyncStatus.outdated = true;
  expect(() => watchDialog(() => undefined)).not.toThrow();
});
