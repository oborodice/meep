import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeApp, FEW, MANY } from "../test/app.ts";
import { main, ranShare, report, type Measured, type Opening } from "./start.ts";

const start = (shown: number) => ({ shown, paint: 20, free: 30, longest: 40, shift: 0.05 });
const opening = (shown: number): Opening => ({
  first: [start(shown)],
  again: [start(shown + 1)],
  offline: [start(shown + 2)],
});
const app = fakeApp();
const measured: Measured = {
  downloads: [
    { path: "/small.js", gzip: 1000, ran: 1 },
    { path: "/large.js", gzip: 60_000, ran: 0.5 },
    { path: "/a.css", gzip: 500 },
  ],
  precache: 99_000,
  few: opening(100),
  many: opening(900),
};

it("動いた文字の割合は、内側の範囲の回数を優先して数える", () => {
  const ranges = [
    { startOffset: 0, endOffset: 8, count: 1 },
    { startOffset: 2, endOffset: 4, count: 0 },
  ];
  const never = [{ startOffset: 6, endOffset: 8, count: 0 }];
  expect(ranShare(10, [{ ranges }, { ranges: never }])).toBeCloseTo(0.4);
});

it("届いたファイルを大きい順に並べ、動いた割合と合計を出す", () => {
  const rows = report(app, measured)
    .split("\n")
    .slice(1, 6)
    .map((line) => line.trim().split(/ {2,}/));
  expect(rows).toEqual([
    ["/large.js", "60.0", "50%"],
    ["/small.js", "1.0", "100%"],
    ["/a.css", "0.5"],
    ["total", "61.5"],
    ["Kept by the Service Worker for opening offline: 99.0 kB"],
  ]);
});

it("開き方ごとに、少ないときと多いときの時間を上下に並べる", () => {
  const lines = report(app, measured).split("\n");
  const at = lines.findIndex((line) => line.startsWith("offline"));
  expect(lines[at]!.split(/ {2,}/).slice(0, 3)).toEqual(["offline", String(FEW), "102 (102-102)"]);
  expect(lines[at + 1]!.trim().split(/ {2,}/).slice(0, 2)).toEqual([String(MANY), "902 (902-902)"]);
});

it("何回か開いたときは、並びのずれも、真ん中の値を出す", () => {
  const again = [0.3, 0.1, 0.2].map((shift) => ({ ...start(1), shift }));
  const few = { ...opening(100), again };
  const line = report(app, { ...measured, few })
    .split("\n")
    .find((line) => line.startsWith("again"));
  expect(line).toMatch(/0\.200$/);
});

it("渡したポートで測り、測ったものを出す。CPU の倍率も受け取る", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const measure = vi.fn(async () => measured);
  expect(await main(["4500", "--slowdown", "4"], async () => app, measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(app, 4500);
  expect(log).toHaveBeenCalledWith(report(app, measured));
});

it("引数が違えば、測らずに使い方を出す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const measure = vi.fn(async () => measured);
  expect(await main(["x"], async () => app, measure)).toBe(WRONG_ARGS);
  expect(measure).not.toHaveBeenCalled();
});

it("Service Worker がなければ、そう言い、オフラインの行を空ける", () => {
  const without = { ...measured, precache: undefined };
  const text = report(app, {
    ...without,
    few: { ...without.few, offline: [] },
    many: { ...without.many, offline: [] },
  });
  expect(text).toContain("No Service Worker: the app doesn't open offline");
  const line = text.split("\n").find((line) => line.startsWith("offline"));
  expect(line!.split(/ {2,}/)).toEqual(["offline", String(FEW), "-", "-", "-", "-", "-"]);
});
