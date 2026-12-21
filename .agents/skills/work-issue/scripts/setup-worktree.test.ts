import { describe, expect, it } from "vitest";
import { setupWorktree } from "./setup-worktree.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

const TOP = "/repo";
const PATH = "/repo/.claude/worktrees/fix";
const ON_ORIGIN = "git -C /repo rev-parse -q --verify refs/remotes/origin/fix";
const LOCAL = "git -C /repo show-ref -q --verify refs/heads/fix";
const LOCK = `git -C /repo worktree lock --reason work-issue ${PATH}`;
const STATUS = `git -C ${PATH} status --porcelain`;
const COPY = `cp -cR /repo/node_modules ${PATH}/node_modules`;

// ほかに決めない限り、どのテストでも同じ答え
const fake = (fails: string[], outputs: Record<string, string> = {}) =>
  fakeShell(fails, {
    "git rev-parse --path-format=absolute --git-common-dir": `${TOP}/.git`,
    ...outputs,
  });

const exists =
  (...paths: string[]) =>
  (path: string) =>
    paths.includes(path);

describe("新しい作業", () => {
  it("名前が空いていれば、origin/main から印を付けた worktree を作り、node_modules を写す", () => {
    const shell = fake([ON_ORIGIN, LOCAL]);
    expect(setupWorktree(shell, exists(), ["--new", "fix"])).toEqual({ path: PATH, reused: false });
    expect(shell.ran).toContain("git -C /repo fetch -q origin");
    expect(shell.ran.slice(-2)).toEqual([
      `git -C /repo worktree add -q --lock --reason work-issue ${PATH} -b fix origin/main`,
      COPY,
    ]);
  });

  it.each<[string, string[], string[]]>([
    ["worktree がある", [ON_ORIGIN, LOCAL], [PATH]],
    ["origin にブランチがある", [LOCAL], []],
    ["手元にブランチがある", [ON_ORIGIN], []],
  ])("%s名前では、何も作らずに止める", (_, fails, paths) => {
    const shell = fake(fails);
    expect(() => setupWorktree(shell, exists(...paths), ["--new", "fix"])).toThrow("already taken");
    expect(shell.ran.filter((line) => line.includes("worktree"))).toEqual([]);
  });
});

describe("続きの作業", () => {
  it("origin にブランチがなければ、止める", () => {
    const shell = fake([ON_ORIGIN]);
    expect(() => setupWorktree(shell, exists(), ["fix"])).toThrow("origin/fix doesn't exist");
  });

  it("worktree がなければ、origin のブランチから印を付けて作る", () => {
    const shell = fake([]);
    expect(setupWorktree(shell, exists(), ["fix"])).toEqual({ path: PATH, reused: false });
    expect(shell.ran).toContain(
      `git -C /repo worktree add -q --lock --reason work-issue ${PATH} -B fix origin/fix`,
    );
  });

  it("前の worktree は、印を付けてから、origin のブランチに合わせて使い直す", () => {
    const shell = fake([]);
    expect(setupWorktree(shell, exists(PATH), ["fix"])).toEqual({ path: PATH, reused: true });
    expect(shell.ran.slice(-3)).toEqual([
      LOCK,
      STATUS,
      `git -C ${PATH} checkout -q -B fix origin/fix`,
    ]);
  });

  it("前の worktree に印が付いていれば(ほかのエージェントが使っている)、触らずに止める", () => {
    const shell = fake([LOCK]);
    expect(() => setupWorktree(shell, exists(PATH), ["fix"])).toThrow("is locked");
    expect(shell.ran.at(-1)).toBe(LOCK);
  });

  it("前の worktree に変更が残っていれば、付けた印を外して止める", () => {
    const shell = fake([], { [STATUS]: " M a.ts" });
    expect(() => setupWorktree(shell, exists(PATH), ["fix"])).toThrow("uncommitted changes");
    expect(shell.ran.slice(-2)).toEqual([STATUS, `git -C /repo worktree unlock ${PATH}`]);
  });
});

describe("どちらの作業も", () => {
  it("node_modules を複製できなければ(macOS の外)、worktree で入れ直す", () => {
    const shell = fake([ON_ORIGIN, LOCAL, COPY]);
    setupWorktree(shell, exists(), ["--new", "fix"]);
    expect(shell.ran.slice(-2)).toEqual([COPY, `(${PATH}) npm ci --silent`]);
  });

  it.each([[["--new"]], [[]]])("ブランチの名前がなければ、使い方を出して止める(%j)", (args) => {
    expect(() => setupWorktree(fake([]), exists(), args)).toThrow("usage:");
  });

  it("/ を含むブランチの名前では、何もせずに止める", () => {
    const shell = fake([]);
    expect(() => setupWorktree(shell, exists(), ["--new", "a/b"])).toThrow("without '/'");
    expect(shell.ran).toEqual([]);
  });
});
