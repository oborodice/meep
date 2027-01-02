import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../scripts/args.ts";
import { fakeShell } from "../../../scripts/test/fake-shell.ts";
import { main } from "./prepare-worktree.ts";

const COPY = "cp -cR /repo/node_modules /work/node_modules";
const INSTALL = "npm ci --loglevel=error";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("渡した checkout の node_modules を、動かしたフォルダに写す", () => {
  const shell = fakeShell([]);
  expect(main(["/repo"], shell, "/work")).toBe(0);
  expect(shell.ran).toEqual([COPY]);
});

it("写せも入れ直せもしなければ、理由を出して 1 で終わる", () => {
  expect(main(["/repo"], fakeShell([COPY, INSTALL]), "/work")).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(INSTALL));
});

it.each([[[]], [["/repo", "/other"]], [["--force", "/repo"]]])(
  "引数が %j なら、何もせずに使い方を出す",
  (args) => {
    const shell = fakeShell([]);
    expect(main(args, shell, "/work")).toBe(WRONG_ARGS);
    expect(shell.ran).toEqual([]);
  },
);
