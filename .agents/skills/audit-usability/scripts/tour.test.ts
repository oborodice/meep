import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../../scripts/args.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { main } from "./tour.ts";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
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

it("用意に失敗したら、サーバを出さずに、失敗で終わる", async () => {
  const shell = fakeShell(["rm -rf .cloudflare/state"]);
  expect(await main(["4473", "out"], shell)).toBe(1);
});
