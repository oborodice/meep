import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../../../audit/scripts/test/nothing-runs.ts";
import { main, report, type Synced } from "./first-sync.ts";

const synced = (memos: number): Synced => ({
  memos,
  done: {
    first: memos * 2,
    newest: memos * 3,
    stored: memos * 4,
    cost: { wait: 0, longest: 60.4, busy: 70, layouts: 1, elements: 1 },
  },
});

it("メモの数ごとに、1件目・一番新しいものが出るまで・全て保存するまで・止まった長さ・処理の合計を1行ずつ出す", () => {
  const rows = report([synced(100), synced(2500)])
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/ +/));
  expect(rows).toEqual([
    ["100", "200", "300", "400", "60", "70"],
    ["2500", "5000", "7500", "10000", "60", "70"],
  ]);
});

it("あきらめたときは、それより長いとだけ出す", () => {
  const last = report([{ memos: 10_000 }])
    .split("\n")
    .at(-1)!;
  expect(last.trim()).toMatch(/^10000 +over \d+( +\?){4}$/);
});

it("渡したポートで測り、測ったものを出す", async () => {
  pretendNothingRuns();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const measure = vi.fn(async () => [synced(100)]);
  expect(await main(["4500"], fakeShell([]), measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(4500);
  expect(log).toHaveBeenCalledWith(report([synced(100)]));
});

it("引数が違えば、測らずに使い方を出す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const measure = vi.fn(async () => [synced(100)]);
  expect(await main(["x"], fakeShell([]), measure)).toBe(WRONG_ARGS);
  expect(measure).not.toHaveBeenCalled();
});
