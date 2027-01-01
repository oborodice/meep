import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../../../audit/scripts/test/nothing-runs.ts";
import { main, report, type Timed } from "./server-cpu.ts";

const cpu = (ms: number, functions: Record<string, number> = { work: ms }) => ({
  ms,
  functions: new Map(Object.entries(functions)),
});
const timed = (name: string, ms: number): Timed => ({ name, few: [cpu(1)], many: [cpu(ms)] });

it("リクエストごとに、少ないときと多いときの時間を並べる", () => {
  const [, row] = report([{ name: "pull", few: [cpu(1), cpu(3), cpu(2)], many: [cpu(40)] }]).split(
    "\n",
  );
  expect(row!.split(/ {2,}/)).toEqual(["pull", "2 (1-3)", "40 (40-40)"]);
});

it("一番長くかかった3つについて、多く使った関数から順に、割合を出す", () => {
  const text = report([
    timed("short", 1),
    timed("long", 30),
    { name: "longest", few: [cpu(1)], many: [cpu(40, { small: 10, parse: 30 })] },
    timed("third", 20),
  ]);
  const explained = text.split("\n").slice(-3);
  expect(explained[0]).toBe("  longest: parse 75%, small 25%");
  expect(explained.map((line) => line.split(":")[0]!.trim())).toEqual(["longest", "long", "third"]);
});

it("渡したポートで測り、測ったものを出す", async () => {
  pretendNothingRuns();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const measure = vi.fn(async () => [timed("pull", 5)]);
  expect(await main(["4500"], fakeShell([]), measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(4500);
  expect(log).toHaveBeenCalledWith(report([timed("pull", 5)]));
});

it("引数が違えば、測らずに使い方を出す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const measure = vi.fn(async () => [timed("pull", 5)]);
  expect(await main(["x"], fakeShell([]), measure)).toBe(WRONG_ARGS);
  expect(measure).not.toHaveBeenCalled();
});
