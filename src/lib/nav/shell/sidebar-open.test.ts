import { beforeEach, expect, it, vi } from "vitest";
import { SIDEBAR_KEY, readSidebarOpen, saveSidebarOpen } from "./sidebar-open";

// Node.js には localStorage がないため、使う分だけの代わりを置く
let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});

it("何も覚えていなければ、開いておく", () => {
  expect(readSidebarOpen()).toBe(true);
});

it("閉じたら覚え、開いたら忘れる(既定の開いた状態に戻す)", () => {
  saveSidebarOpen(false);
  expect(readSidebarOpen()).toBe(false);
  expect(stored.has(SIDEBAR_KEY)).toBe(true);
  saveSidebarOpen(true);
  expect(readSidebarOpen()).toBe(true);
  expect(stored.has(SIDEBAR_KEY)).toBe(false);
});
