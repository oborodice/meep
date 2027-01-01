import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../../audit/scripts/test/nothing-runs.ts";
import { main } from "./tour.ts";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  pretendNothingRuns();
});

it.each([
  ["何もない", []],
  ["フォルダがない", ["4473"]],
  ["ポートが数でない", ["x", "out"]],
  ["ポートが0番", ["0", "out"]],
  ["知らない状態", ["4473", "out", "memos", "nowhere"]],
])("%sなら、手元のデータを消さずに、使い方を出して止まる", async (_, args) => {
  const shell = fakeShell([]);
  expect(await main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage:"));
});

it("使えないポートなら、手元のデータを消さずに、理由を出して失敗で終わる", async () => {
  vi.unstubAllGlobals(); // 本物の fetch は、このポートを、つながずに断る
  const shell = fakeShell([]);
  expect(await main(["6000", "out"], shell)).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("6000: bad port"));
});

it("用意に失敗したら、サーバを出さずに、失敗で終わる", async () => {
  const shell = fakeShell(["rm -rf .cloudflare/state"]);
  expect(await main(["4473", "out"], shell)).toBe(1);
});
