// プロジェクトのファイルの代わり: 何も動かさない
import { vi } from "vitest";
import type { App } from "../app-file.ts";

export const FEW = 200;
export const MANY = 10_000;

export const fakeApp = () => ({
  few: FEW,
  many: MANY,
  prepare: vi.fn<App["prepare"]>(),
  fill: vi.fn<App["fill"]>(),
  start: vi.fn<App["start"]>(),
  firstScreen: "input",
  entry: "article",
  signIn: vi.fn<App["signIn"]>(),
  openFilled: vi.fn<App["openFilled"]>(),
  arrivals: { "first shown": async () => {}, "all stored": async () => {} },
  screens: [],
  actions: { edit: async () => {}, screens: async () => {} },
  requests: vi.fn<App["requests"]>(),
  usageTest: {
    path: "worker/audit-performance-usage.integration.test.ts",
    project: "in-workerd",
    counts: "worker/counts.worker.ts",
  },
});
