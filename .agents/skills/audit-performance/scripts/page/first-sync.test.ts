import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeApp } from "../test/app.ts";
import { main, report, type Synced } from "./first-sync.ts";

const app = fakeApp();
const NAMES = Object.keys(app.arrivals);
const synced = (entries: number): Synced => ({
  entries,
  done: {
    arrivals: { "all stored": entries * 4, "first shown": entries * 2 },
    cost: { wait: 0, longest: 60.4, busy: 70, layouts: 1, elements: 1 },
  },
});

it("中身の数ごとに、待つものが来るまで(アプリの決めた順)・止まった長さ・処理の合計を1行ずつ出す", () => {
  const rows = report(NAMES, [synced(100), synced(2500)])
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/ +/));
  expect(rows).toEqual([
    ["100", "200", "400", "60", "70"],
    ["2500", "5000", "10000", "60", "70"],
  ]);
});

it("あきらめたときは、それより長いとだけ出す", () => {
  const last = report(NAMES, [{ entries: 10_000 }])
    .split("\n")
    .at(-1)!;
  expect(last.trim()).toMatch(/^10000 +over \d+( +\?){3}$/);
});

it("渡したポートで測り、測ったものを出す", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const measure = vi.fn(async () => [synced(100)]);
  expect(await main(["4500"], async () => app, measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(app, 4500);
  expect(log).toHaveBeenCalledWith(report(NAMES, [synced(100)]));
});

it("引数が違えば、測らずに使い方を出す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const measure = vi.fn(async () => [synced(100)]);
  expect(await main(["x"], async () => app, measure)).toBe(WRONG_ARGS);
  expect(measure).not.toHaveBeenCalled();
});
