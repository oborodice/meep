import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { checkMessages } from "./check-commits.ts";

const SIGNED =
  "Co-Authored-By: Claude <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/x";

// 何が出るかは git が決めるので、その場かぎりのリポジトリで本物の git を動かす。
// base(origin/main)には、確かめに引っかかるコミットが先にある
function repository() {
  const top = mkdtempSync(join(tmpdir(), "check-commits-"));
  onTestFinished(() => rmSync(top, { recursive: true, force: true }));
  const shell: Shell = {
    ...realShell,
    read: (...[command, args]) => realShell.read(command, args, top),
  };
  const git = (...args: string[]) => shell.read("git", args);
  const commit = (message: string) => {
    git("commit", "-q", "--no-verify", "--allow-empty", "-m", message);
    return git("rev-parse", "--short", "HEAD");
  };
  git("init", "-q", "-b", "main");
  git("config", "user.name", "a");
  git("config", "user.email", "a@example.com");
  git("config", "commit.gpgsign", "false");
  commit("Old\n\nWith a body.");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  return { shell, git, commit };
}

describe("checkMessages", () => {
  it.each([
    ["題だけ", "Add a"],
    ["題と署名", `Add a\n\n${SIGNED}`],
    ["題と、空の行で分かれた署名", `Add a\n\n${SIGNED.replace("\n", "\n\n")}`],
  ])("%sのコミットなら、止めない", (_, message) => {
    const { shell, commit } = repository();
    commit(message);
    expect(() => checkMessages(shell, "main")).not.toThrow();
  });

  it.each([
    ["本文", `Add a\n\nBecause b.\n\n${SIGNED}`],
    ["署名の後の本文", `Add a\n\n${SIGNED}\n\nBecause b.`],
    ["題の2行目", `Add a\nand b\n\n${SIGNED}`],
    ["空の行を置かない署名", `Add a\n${SIGNED}`],
    ["署名に似た説明", "Add a\n\nNote: because b."],
    ["名前だけで中身のない行", "Add a\n\nAs-follows:"],
    ["文の途中の、署名に似た語", "Add a\n\nThis is a follow-up: because b."],
  ])("%sがあるコミットなら、それだけを挙げて止める", (_, message) => {
    const { shell, commit } = repository();
    commit(`First\n\n${SIGNED}`);
    const long = commit(message);
    commit(`Last\n\n${SIGNED}`);
    expect(() => checkMessages(shell, "main")).toThrow(
      `such as Co-Authored-By):\n${long} Add a\nput what`,
    );
  });

  it("長いコミットがいくつもあれば、全部を挙げる", () => {
    const { shell, commit } = repository();
    const first = commit("Add a\n\nBecause b.");
    const second = commit("Add c\n\nBecause d.");
    expect(() => checkMessages(shell, "main")).toThrow(`\n${second} Add c\n${first} Add a\n`);
  });
});
