import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../../audit/scripts/test/nothing-runs.ts";
import { main } from "./leave-while-typing.ts";

const tryAll = vi.fn(async () => {});

beforeEach(() => {
  tryAll.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  pretendNothingRuns();
});

it("手元のデータを空にしてビルドしてから、渡したポートとブラウザで試す", async () => {
  const shell = fakeShell([]);
  tryAll.mockImplementation(async () => {
    expect(shell.ran).toEqual([
      "rm -rf .cloudflare/state",
      "npm run -s db:migrate",
      expect.stringContaining("vite build"),
    ]);
  });
  expect(await main(["4473", "/chromium"], shell, tryAll)).toBe(0);
  expect(tryAll).toHaveBeenCalledWith(4473, "/chromium");
});

it("ブラウザを渡さなければ、決めずに試す", async () => {
  expect(await main(["4473"], fakeShell([]), tryAll)).toBe(0);
  expect(tryAll).toHaveBeenCalledWith(4473, undefined);
});

it("途中で止まれば、理由を出して 1 で終わる", async () => {
  tryAll.mockRejectedValue(new Error("The server on port 4473 stopped"));
  expect(await main(["4473"], fakeShell([]), tryAll)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("The server on port 4473 stopped");
});

it("使えないポートなら、何も消さず、試さずに、理由を出して 1 で終わる", async () => {
  vi.unstubAllGlobals(); // 本物の fetch は、このポートを、つながずに断る
  const shell = fakeShell([]);
  expect(await main(["6000"], shell, tryAll)).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(tryAll).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("6000: bad port"));
});

it("用意できなければ、試さずに 1 で終わる", async () => {
  expect(await main(["4473"], fakeShell(["npm run -s db:migrate"]), tryAll)).toBe(1);
  expect(tryAll).not.toHaveBeenCalled();
});

it.each([
  ["引数がない", []],
  ["ポートが数でない", ["x"]],
  ["ポートが 0 の", ["0"]],
  ["ブラウザが空の", ["4473", ""]],
  ["引数が多い", ["4473", "/chromium", "x"]],
])("%sときは、何も消さず、試さずに、使い方を出す", async (_, args) => {
  const shell = fakeShell([]);
  expect(await main(args, shell, tryAll)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(tryAll).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
