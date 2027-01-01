import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./check-tools.ts";

const use = vi.fn(async (_port: number) => {});

beforeEach(() => {
  use.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("手元のデータを消さずにビルドしてから、渡したポートで道具を使う", async () => {
  const shell = fakeShell([]);
  use.mockImplementation(async () => {
    expect(shell.ran).toEqual(["npm run -s db:migrate", expect.stringContaining("vite build")]);
  });
  expect(await main(["4473"], shell, use)).toBe(0);
  expect(use).toHaveBeenCalledWith(4473);
});

it("道具が合わなければ、理由を出して 1 で終わる", async () => {
  use.mockRejectedValue(new Error("Can't sign out: no button"));
  expect(await main(["4473"], fakeShell([]), use)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("Can't sign out: no button");
});

it("用意できなければ、道具を使わずに 1 で終わる", async () => {
  expect(await main(["4473"], fakeShell(["npm run -s db:migrate"]), use)).toBe(1);
  expect(use).not.toHaveBeenCalled();
});

it.each([
  ["ポートがない", []],
  ["ポートの後ろに文字がある", ["4473a"]],
  ["ポートの前に文字がある", ["a4473"]],
  ["ポートが 0 の", ["0"]],
  ["引数が多い", ["4473", "1"]],
  ["知らないフラグがある", ["4473", "--empty"]],
])("%sときは、何もせずに使い方を出す", async (_, args) => {
  const shell = fakeShell([]);
  expect(await main(args, shell, use)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(use).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
