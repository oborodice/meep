import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../../audit/scripts/test/nothing-runs.ts";
import { fixSlowdown } from "./page/phone-speed.ts";
import { runOnPort } from "./run-on-port.ts";

vi.mock("./page/phone-speed.ts");

const usage = "usage: it";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  pretendNothingRuns();
});

it("空のデータから用意してから、渡したポートで測り、測ったものを出す", async () => {
  const shell = fakeShell([]);
  const measure = vi.fn(async () => {
    expect(shell.ran[0]).toBe("rm -rf .cloudflare/state");
    return "measured";
  });
  expect(await runOnPort({ usage, args: ["4500"], shell }, measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(4500, undefined);
  expect(console.log).toHaveBeenCalledWith("measured");
});

it("組があるスクリプトには、渡した組も渡す", async () => {
  const measure = vi.fn(async () => "");
  await runOnPort({ usage, args: ["4500", "b"], shell: fakeShell([]) }, measure, ["a", "b"]);
  expect(measure).toHaveBeenCalledWith(4500, "b");
});

it("CPU を遅くするスクリプトでは、渡した倍率に決めてから測る。渡さなければ決めない", async () => {
  const measure = vi.fn(async () => "");
  const run = (args: string[]) =>
    runOnPort({ usage, args, shell: fakeShell([]), slows: true }, measure);
  await run(["4500"]);
  expect(fixSlowdown).not.toHaveBeenCalled();
  measure.mockImplementation(async () => {
    expect(fixSlowdown).toHaveBeenCalledWith(4);
    return "";
  });
  expect(await run(["4500", "--slowdown", "4"])).toBe(0);
});

it.each(["0", "x", "1.5"])("倍率が %s なら、何もせずに使い方を出す", async (times) => {
  const shell = fakeShell([]);
  const args = ["1", "--slowdown", times];
  expect(await runOnPort({ usage, args, shell, slows: true }, async () => "")).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
});

it("使えないポートなら、何も消さず、測らずに、理由を出して1で終わる", async () => {
  vi.unstubAllGlobals(); // 本物の fetch は、このポートを、つながずに断る
  const shell = fakeShell([]);
  const measure = vi.fn(async () => "");
  expect(await runOnPort({ usage, args: ["6000"], shell }, measure)).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(measure).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("6000: bad port"));
});

it("測れなければ、理由を出して1で終わる", async () => {
  const measure = () => Promise.reject(new Error("lost"));
  expect(await runOnPort({ usage, args: ["4500"], shell: fakeShell([]) }, measure)).toBe(1);
  expect(vi.mocked(console.error).mock.calls.join()).toContain("lost");
});

it.each([
  [[], undefined],
  [["x"], undefined],
  [["0"], undefined],
  [["1", "2"], undefined],
  [["1", "--slowdown", "4"], undefined],
  [["1"], ["a"]],
  [["1", "x"], ["a"]],
  [["1", "a", "a"], ["a"]],
])("引数が %j(組は %j)なら、何もせずに使い方を出す", async (args, groups) => {
  const shell = fakeShell([]);
  expect(await runOnPort({ usage, args, shell }, async () => "", groups)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
});
