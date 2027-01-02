import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, type PathLike, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { ASKING, TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { PREPARE } from "../../working-rules/scripts/worktree.ts";
import { main } from "./throwaway-copy.ts";

// スキルを置いたプロジェクトの一番上と、そこから見た、gh の代わり
const HERE = join(import.meta.dirname, "../../../..");
const STAND_IN = ".agents/skills/smoke-test/scripts/stand-in-for-gh.ts";
const COMMON = "git rev-parse --path-format=absolute --git-common-dir";
const TOP = { "git rev-parse --show-toplevel": HERE, [COMMON]: "/repo/.git" };
const CLONE = "git clone -q --bare /repo /tmp/try/origin.git";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("今のコミットを既定のブランチに持つ origin と、外に出ないその写しと、gh の代わりを作り、写しの場所を出す", () => {
  const shell = fakeShell([], { ...TOP, ...TRUNK });
  expect(main(["/tmp/try"], shell, () => true)).toBe(0);
  expect(shell.ran).toEqual([
    "git rev-parse --show-toplevel",
    ...ASKING,
    COMMON,
    CLONE,
    `git --git-dir /tmp/try/origin.git fetch -q --update-shallow ${HERE} +HEAD:refs/heads/trunk`,
    "git --git-dir /tmp/try/origin.git symbolic-ref HEAD refs/heads/trunk",
    "git clone -q /tmp/try/origin.git /tmp/try/repo",
    "git -C /tmp/try/repo config protocol.allow never",
    "git -C /tmp/try/repo config protocol.file.allow always",
    `(/tmp/try/repo) ${process.execPath} ${HERE}/${PREPARE} ${HERE}`,
    "mkdir /tmp/try/bin",
    `ln -s /tmp/try/repo/${STAND_IN} /tmp/try/bin/gh`,
  ]);
  expect(console.log).toHaveBeenCalledWith("/tmp/try/repo");
});

it("スキルも用意のスクリプトもないプロジェクトでは、今のスキルの gh の代わりを使う", () => {
  const shell = fakeShell([], { ...TOP, "git rev-parse --show-toplevel": "/elsewhere" });
  expect(main(["/tmp/try"], shell, () => false)).toBe(0);
  expect(shell.ran.filter((command) => command.startsWith("ln "))).toEqual([
    `ln -s ${join(HERE, STAND_IN)} /tmp/try/bin/gh`,
  ]);
});

it("プロジェクトの中にあっても、写しに入らないスキル(コミットしていない)なら、今のものを使う", () => {
  const shell = fakeShell([], TOP);
  expect(main(["/tmp/try"], shell, () => false)).toBe(0);
  expect(shell.ran).toContain(`ln -s ${join(HERE, STAND_IN)} /tmp/try/bin/gh`);
});

it("プロジェクトの外のスキルなら、同じ道のりのファイルがあっても、今のものを使う", () => {
  const shell = fakeShell([], { ...TOP, "git rev-parse --show-toplevel": "/elsewhere" });
  expect(main(["/tmp/try"], shell, () => true)).toBe(0);
  expect(shell.ran).toContain(`ln -s ${join(HERE, STAND_IN)} /tmp/try/bin/gh`);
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

it("途中で失敗したら、作りかけは消し、前からあるものは残す", () => {
  const folder = mkdtempSync(join(tmpdir(), "throwaway-copy-test-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  mkdirSync(join(folder, "bin"));
  const shell = fakeShell([], TOP);
  const read: typeof shell.read = (command, args, cwd) => {
    if (command === process.execPath) throw new Error("no network");
    if (args[0] === "clone") mkdirSync(args.at(-1)!);
    return shell.read(command, args, cwd);
  };
  const exists = (path: PathLike) => String(path).endsWith(PREPARE) || existsSync(path);
  expect(main([folder], { ...shell, read }, exists)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("no network");
  expect(readdirSync(folder)).toEqual(["bin"]);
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
