import { beforeEach, expect, it, vi } from "vitest";
import { useFakeClock } from "../../../test/clock";
import { gate } from "../../../test/gate";
import { DOUBLE_PRESS_MS } from "../../stray-press";
import { Saving } from "./saving.svelte";

beforeEach(() => useFakeClock());

it("すぐ済んでも、続けて2度押したとみなす時間が過ぎるまでは、もう一度は保存しない", async () => {
  const saving = new Saving();
  const save = vi.fn(async () => {});
  await saving.run(save);
  expect(saving.running).toBe(false);
  vi.advanceTimersByTime(DOUBLE_PRESS_MS - 1);
  expect(saving.inactive).toBe(true);
  await saving.run(save);
  expect(save).toHaveBeenCalledOnce();

  vi.advanceTimersByTime(1);
  expect(saving.inactive).toBe(false);
  await saving.run(save);
  expect(save).toHaveBeenCalledTimes(2);
});

it("時間が過ぎても、済むまでは、もう一度は保存しない", async () => {
  const saving = new Saving();
  const { opened, open } = gate();
  const save = vi.fn(() => opened);
  const first = saving.run(save);
  vi.advanceTimersByTime(DOUBLE_PRESS_MS);
  expect(saving.running).toBe(true);
  expect(saving.inactive).toBe(true);
  await saving.run(save);
  expect(save).toHaveBeenCalledOnce();

  open();
  await first;
  expect(saving.running).toBe(false);
  expect(saving.inactive).toBe(false);
});

it("失敗しても、また押せるようにする", async () => {
  const saving = new Saving();
  await expect(saving.run(() => Promise.reject(new Error("failed")))).rejects.toThrow("failed");
  vi.advanceTimersByTime(DOUBLE_PRESS_MS);
  expect(saving.running).toBe(false);
  expect(saving.inactive).toBe(false);
});
