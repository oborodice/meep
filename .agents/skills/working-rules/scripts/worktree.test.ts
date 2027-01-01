import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeShell } from "./test/fake-shell.ts";
import { copyPackages, withWorktree } from "./worktree.ts";

describe("その間だけの worktree", () => {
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
});

describe("node_modules", () => {
  const COPY = "cp -cR /repo/node_modules /work/node_modules";

  it("元の checkout から写す", () => {
    const shell = fakeShell([]);
    copyPackages(shell, "/repo", "/work");
    expect(shell.ran).toEqual([COPY]);
  });

  it("写せなければ(macOS の外)、worktree で入れ直す", () => {
    const shell = fakeShell([COPY]);
    copyPackages(shell, "/repo", "/work", () => true);
    expect(shell.ran).toEqual([COPY, "(/work) npm ci --loglevel=error"]);
  });

  it.each([
    ["package-lock.json がなければ、入れ直さず、そう言う", ["/repo/node_modules"], 1],
    ["元の checkout に node_modules もなければ、何も言わない", [], 0],
  ])("写せず、%s", (_, files, said) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([COPY]);
    copyPackages(shell, "/repo", "/work", (path) => files.includes(path));
    expect(shell.ran).toEqual([COPY]);
    expect(console.error).toHaveBeenCalledTimes(said);
  });

  it("写す途中で止められれば(Ctrl-C)、入れ直さずに止める", () => {
    const shell = fakeShell([]);
    const attempt = () => ({ succeeded: false, output: "", stopped: true });
    expect(() => copyPackages({ ...shell, attempt }, "/repo", "/work")).toThrow(
      "stopped while copying",
    );
    expect(shell.ran).toEqual([]);
  });
});
