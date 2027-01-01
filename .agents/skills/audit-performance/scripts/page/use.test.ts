import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeApp, FEW, MANY } from "../test/app.ts";
import { main, report, type Used } from "./use.ts";

const used = (wait: number): Used =>
  new Map([
    [
      "type",
      [1, 2, 3].map((n) => ({ wait: wait * n, longest: 0, busy: 50, layouts: n, elements: 4 })),
    ],
  ]);

const app = fakeApp();
const both: [Used, Used] = [used(10), used(100)];

it("操作ごとに、少ないときと多いときを上下に並べる。時間は幅も、数は真ん中の値だけを出す", () => {
  const rows = report(app, ...both)
    .split("\n")
    .map((line) => line.trim().split(/ {2,}/));
  expect(rows[1]).toEqual(["type", String(FEW), "20 (10-30)", "0 (0-0)", "50 (50-50)", "2", "4"]);
  expect(rows[2]).toEqual([String(MANY), "200 (100-300)", "0 (0-0)", "50 (50-50)", "2", "4"]);
});

it("渡したポートと組で測り、測ったものを出す。CPU の倍率も受け取る", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const measure = vi.fn(async () => both);
  expect(await main(["4500", "edit", "--slowdown", "4"], async () => app, measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(app, 4500, "edit");
  expect(log).toHaveBeenCalledWith(report(app, ...both));
});

it("引数が違えば、測らずに使い方を出す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const measure = vi.fn(async () => both);
  expect(await main(["4500", "typing"], async () => app, measure)).toBe(WRONG_ARGS);
  expect(measure).not.toHaveBeenCalled();
});
