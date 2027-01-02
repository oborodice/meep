import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeShell } from "./test/fake-shell.ts";
import { realShell } from "./shell.ts";
import {
  addLockedWorktree,
  PREPARE,
  prepareWorktree,
  withWorktree,
  worktreePath,
} from "./worktree.ts";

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

it("残す worktree は、無視する決まりのないプロジェクトでも、元の checkout の git status に出ない", () => {
  const top = mkdtempSync(join(tmpdir(), "worktree-"));
  onTestFinished(() => rmSync(top, { recursive: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: top, encoding: "utf8" });
  const author = ["-c", "user.name=a", "-c", "user.email=a", "-c", "commit.gpgsign=false"];
  git("init", "-q");
  git(...author, "commit", "-q", "--no-verify", "--allow-empty", "-m", "a");
  const path = worktreePath(top, "fix");
  addLockedWorktree(realShell, top, path, "test", ["--detach"]);
  expect(existsSync(join(path, ".git"))).toBe(true);
  expect(git("status", "--porcelain", "--untracked-files=all")).toBe("");
  // もうあるものは、書き換えない
  const ignore = join(path, "../.gitignore");
  writeFileSync(ignore, "*\n!kept\n");
  addLockedWorktree(realShell, top, worktreePath(top, "other"), "test", ["--detach"]);
  expect(readFileSync(ignore, "utf8")).toBe("*\n!kept\n");
});

describe("worktree の用意", () => {
  it("スクリプトは、新しいフォルダの中で、元の checkout の場所を受け取って動く", () => {
    const folder = realpathSync(mkdtempSync(join(tmpdir(), "worktree-")));
    onTestFinished(() => rmSync(folder, { recursive: true }));
    const [top, path] = [join(folder, "top"), join(folder, "new")];
    mkdirSync(dirname(join(top, PREPARE)), { recursive: true });
    mkdirSync(path);
    writeFileSync(
      join(top, PREPARE),
      `import { writeFileSync } from "node:fs";
      const from: string = process.argv[2]!;
      writeFileSync(from + "/prepared", process.cwd() + " " + from);`,
    );
    prepareWorktree(realShell, top, path);
    expect(readFileSync(join(top, "prepared"), "utf8")).toBe(`${path} ${top}`);
  });

  it("プロジェクトのスクリプトがあれば、元の checkout のものを、worktree の中で動かす", () => {
    const shell = fakeShell([]);
    prepareWorktree(shell, "/repo", "/work", (path) => path === `/repo/${PREPARE}`);
    expect(shell.ran).toEqual([`(/work) ${process.execPath} /repo/${PREPARE} /repo`]);
  });

  it("元の checkout になければ、worktree にあっても動かさず、何も入れていないと言う", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([]);
    prepareWorktree(shell, "/repo", "/work", (path) => path === `/work/${PREPARE}`);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("nothing was installed in /work"),
    );
  });
});
