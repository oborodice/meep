import { expect, it, vi } from "vitest";
import { NOTICE_SHOWN_MS, ShownFor } from "./shown-for.svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";

it("始めは出していない", () => {
  expect(new ShownFor().shown).toBe(false);
});

it("出すと、知らせを出しておく時間が過ぎたら消える", () => {
  useFakeTimeouts();
  const notice = new ShownFor();
  notice.show();
  expect(notice.shown).toBe(true);
  vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1);
  expect(notice.shown).toBe(true);
  vi.advanceTimersByTime(1);
  expect(notice.shown).toBe(false);
});

it("消える前にまた出したら、そこから数え直す", () => {
  useFakeTimeouts();
  const notice = new ShownFor();
  notice.show();
  vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1_000);
  notice.show();
  vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1);
  expect(notice.shown).toBe(true);
  vi.advanceTimersByTime(1);
  expect(notice.shown).toBe(false);
});

it("消すと、すぐ消え、消す予定も残さない", () => {
  useFakeTimeouts();
  const notice = new ShownFor();
  notice.show();
  notice.hide();
  expect(notice.shown).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("消した後にまた出したら、そこから数える", () => {
  useFakeTimeouts();
  const notice = new ShownFor();
  notice.show();
  vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1_000);
  notice.hide();
  notice.show();
  vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1);
  expect(notice.shown).toBe(true);
  vi.advanceTimersByTime(1);
  expect(notice.shown).toBe(false);
});
