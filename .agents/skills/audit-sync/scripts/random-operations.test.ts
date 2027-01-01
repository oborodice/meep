import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../../audit/scripts/test/nothing-runs.ts";
import { main } from "./random-operations.ts";

const result = { written: 3, deleted: 1, found: [] as string[] };
const operate = vi.fn(async () => result);
const printed = () => vi.mocked(console.log).mock.calls.flat().join("\n");

beforeEach(() => {
  operate.mockReset();
  operate.mockResolvedValue(result);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  pretendNothingRuns();
});

it("手元のデータを空にしてビルドしてから、渡したポートと種で動かす", async () => {
  const shell = fakeShell([]);
  operate.mockImplementation(async () => {
    expect(shell.ran).toEqual([
      "rm -rf .cloudflare/state",
      "npm run -s db:migrate",
      expect.stringContaining("vite build"),
    ]);
    return result;
  });
  expect(await main(["4473", "7"], shell, operate)).toBe(0);
  expect(operate).toHaveBeenCalledWith(4473, 7, undefined);
  expect(printed()).toBe("Seed 7: 3 written, 1 deleted for good\nEverything agrees");
});

it("除く操作を渡す", async () => {
  expect(await main(["4473", "7", "--without", "suspend"], fakeShell([]), operate)).toBe(0);
  expect(operate).toHaveBeenCalledWith(4473, 7, "suspend");
});

it("食い違いが残れば、全部を出して 1 で終わる", async () => {
  operate.mockResolvedValue({ ...result, found: ["#1 is gone", "#2 came back"] });
  expect(await main(["4473", "7"], fakeShell([]), operate)).toBe(1);
  expect(printed()).toContain("#1 is gone\n#2 came back");
  expect(printed()).not.toContain("Everything agrees");
});

it("途中で止まれば、理由を出して 1 で終わる", async () => {
  operate.mockRejectedValue(new Error("The server on port 4473 stopped"));
  expect(await main(["4473", "7"], fakeShell([]), operate)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("The server on port 4473 stopped");
});

it("使えないポートなら、何も消さず、動かさずに、理由を出して 1 で終わる", async () => {
  vi.unstubAllGlobals(); // 本物の fetch は、このポートを、つながずに断る
  const shell = fakeShell([]);
  expect(await main(["6000", "7"], shell, operate)).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(operate).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("6000: bad port"));
});

it("用意できなければ、動かさずに 1 で終わる", async () => {
  expect(await main(["4473", "7"], fakeShell(["npm run -s db:migrate"]), operate)).toBe(1);
  expect(operate).not.toHaveBeenCalled();
});

it.each([
  ["引数がない", []],
  ["種がない", ["4473"]],
  ["引数が多い", ["4473", "1", "2"]],
  ["ポートが数でない", ["port", "1"]],
  ["種が 0 の", ["4473", "0"]],
  ["知らないフラグがある", ["4473", "1", "--steps"]],
  ["除く操作の名前が違う", ["4473", "1", "--without", "toString"]],
])("%sときは、何も消さず、動かさずに、使い方を出す", async (_, args) => {
  const shell = fakeShell([]);
  expect(await main(args, shell, operate)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(operate).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
