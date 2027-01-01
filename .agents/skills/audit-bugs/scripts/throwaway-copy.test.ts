import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./throwaway-copy.ts";

const COMMON = "git rev-parse --path-format=absolute --git-common-dir";
const TOP = { "git rev-parse --show-toplevel": "/repo/worktree", [COMMON]: "/repo/.git" };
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
    COMMON,
    CLONE,
    "git --git-dir /tmp/try/origin.git fetch -q --update-shallow /repo/worktree +HEAD:refs/heads/main",
    "git clone -q -b main /tmp/try/origin.git /tmp/try/repo",
    "ln -s /repo/worktree/node_modules /tmp/try/repo/node_modules",
    "git -C /tmp/try/repo config protocol.allow never",
    "git -C /tmp/try/repo config protocol.file.allow always",
    "mkdir /tmp/try/bin",
    "ln -s /tmp/try/repo/.agents/skills/smoke-test/scripts/stand-in-for-gh.ts /tmp/try/bin/gh",
  ]);
  expect(console.log).toHaveBeenCalledWith("/tmp/try/repo");
});

it("履歴の浅い clone の worktree からも、ブランチのないコミットまで、履歴の読める写しを作る", () => {
  const folder = mkdtempSync(join(tmpdir(), "throwaway-copy-test-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const run = (cwd: string, command: string, ...args: string[]) => {
    const names = { GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a", GIT_COMMITTER_NAME: "a" };
    const env = { ...process.env, ...names, GIT_COMMITTER_EMAIL: "a" };
    const ran = spawnSync(command, args, { cwd: join(folder, cwd), env, encoding: "utf8" });
    expect(ran.status, ran.stderr).toBe(0);
    return ran.stdout;
  };
  const commit = (cwd: string, message: string) =>
    run(cwd, "git", "commit", "-q", "--allow-empty", "-m", message);
  run(".", "git", "init", "-q", "-b", "main", "full");
  commit("full", "Cut off");
  commit("full", "Last on main");
  run(".", "git", "clone", "-q", "--depth", "1", `file://${folder}/full`, "shallow");
  // main とは別のところで切れている履歴の上で作業する
  run("full", "git", "switch", "-q", "-c", "other", "HEAD~1");
  commit("full", "Cut off too");
  commit("full", "Last on other");
  run("shallow", "git", "fetch", "-q", "--depth", "1", "origin", "other");
  run("shallow", "git", "worktree", "add", "-q", "--detach", "../worktree", "FETCH_HEAD");
  commit("worktree", "On no branch");
  run("worktree", process.execPath, join(import.meta.dirname, "throwaway-copy.ts"), "../try");
  expect(run("try/repo", "git", "log", "--format=%s")).toBe("On no branch\nLast on other\n");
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
