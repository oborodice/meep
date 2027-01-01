import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeApp } from "../test/app.ts";
import { main, report, type Idle } from "./idle.ts";

const app = fakeApp();
const idle: Idle = {
  entries: 100,
  requests: 8,
  busy: 40.4,
  memory: [
    { megabytes: 1.25, nodes: 10 },
    { megabytes: 2, nodes: 30 },
  ],
};

it("触らない間のリクエストと処理、開いたすぐ後と回るたびの、覚えている量を出す", () => {
  const rows = report([idle])
    .split("\n")
    .map((line) => line.trim().split(/ {2,}/));
  expect(rows[1]).toEqual(["100 entries", "8", "40"]);
  expect(rows.slice(-2)).toEqual([
    ["100 entries, just opened", "1.3", "10"],
    ["after round 1", "2.0", "30"],
  ]);
});

it("渡したポートで測り、測ったものを出す", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const measure = vi.fn(async () => [idle]);
  expect(await main(["4500"], async () => app, measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(app, 4500);
  expect(log).toHaveBeenCalledWith(report([idle]));
});

it("引数が違えば、測らずに使い方を出す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const measure = vi.fn(async () => [idle]);
  expect(await main(["x"], async () => app, measure)).toBe(WRONG_ARGS);
  expect(measure).not.toHaveBeenCalled();
});
