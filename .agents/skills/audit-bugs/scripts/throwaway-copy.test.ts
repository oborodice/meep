import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../../scripts/args.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { main } from "./throwaway-copy.ts";

const TOP = { "git rev-parse --show-toplevel": "/repo" };
const CLONE = "git clone -q --bare /repo /tmp/try/origin.git";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("今のコミットを main に持つ origin と、外に出ないその写しと、gh の代わりを作り、写しの場所を出す", () => {
  const shell = fakeShell([], TOP);
  expect(main(["/tmp/try"], shell)).toBe(0);
  expect(shell.ran).toEqual([
    "git rev-parse --show-toplevel",
    CLONE,
    "git --git-dir /tmp/try/origin.git branch -f main HEAD",
    "git clone -q -b main /tmp/try/origin.git /tmp/try/repo",
    "ln -s /repo/node_modules /tmp/try/repo/node_modules",
    "git -C /tmp/try/repo config protocol.allow never",
    "git -C /tmp/try/repo config protocol.file.allow always",
    "mkdir /tmp/try/bin",
    "ln -s /tmp/try/repo/.agents/skills/smoke-test/scripts/stand-in-for-gh.ts /tmp/try/bin/gh",
  ]);
  expect(console.log).toHaveBeenCalledWith("/tmp/try/repo");
});

it("途中で失敗したら、先へ進まず、理由を出して 1 で終わる", () => {
  const shell = fakeShell([CLONE], TOP);
  expect(main(["/tmp/try"], shell)).toBe(1);
  expect(shell.ran.at(-1)).toBe(CLONE);
  expect(console.error).toHaveBeenCalledWith(`failed: ${CLONE}`);
});

it.each([
  ["引数がない", []],
  ["引数が多い", ["/tmp/try", "/tmp/other"]],
  ["知らないフラグがある", ["--force", "/tmp/try"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([], TOP);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
