import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withWorktree } from "./temporary-worktree.ts";
import { fakeShell } from "./test/fake-shell.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "worktree-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const add = () => `git -C /repo worktree add -q --detach ${dir} v1.2.3`;
const remove = () => `git -C /repo worktree remove --force ${dir}`;

it("ref を取り出してから work を動かし、worktree を消して、work の答えを返す", () => {
  const shell = fakeShell([]);
  const work = () => {
    expect(shell.ran).toEqual([add()]);
    return "答え";
  };
  expect(withWorktree(shell, "/repo", "v1.2.3", dir, work)).toBe("答え");
  expect(shell.ran).toEqual([add(), remove()]);
});

it("ref を取り出せなければ、work を動かさず、フォルダを消して止める", () => {
  const shell = fakeShell([add()]);
  const work = vi.fn();
  expect(() => withWorktree(shell, "/repo", "v1.2.3", dir, work)).toThrow(add());
  expect(work).not.toHaveBeenCalled();
  expect(existsSync(dir)).toBe(false);
  expect(shell.ran).toEqual([add()]);
});

it("work が失敗しても、worktree を消す", () => {
  const shell = fakeShell([]);
  const fail = () => {
    throw new Error("build failed");
  };
  expect(() => withWorktree(shell, "/repo", "v1.2.3", dir, fail)).toThrow("build failed");
  expect(shell.ran).toEqual([add(), remove()]);
});
