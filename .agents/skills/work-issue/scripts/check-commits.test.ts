import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { checkMessages, LARGE_LINES, largeNotice } from "./check-commits.ts";

const SIGNED =
  "Co-Authored-By: Claude <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/x";

const lines = (count: number) => "a\n".repeat(count);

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
  // 渡したファイルを書いて、コミットする
  const commit = (message: string, files: Record<string, string> = {}) => {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(top, path)), { recursive: true });
      writeFileSync(join(top, path), content);
    }
    git("add", "-A");
    git("commit", "-q", "--no-verify", "--allow-empty", "-m", message);
    return git("rev-parse", "--short", "HEAD");
  };
  git("init", "-q", "-b", "main");
  git("config", "user.name", "a");
  git("config", "user.email", "a@example.com");
  git("config", "commit.gpgsign", "false");
  commit("Old\n\nWith a body.", { "old.ts": lines(LARGE_LINES + 1) });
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

describe("largeNotice", () => {
  const listed = (...files: string[]) =>
    expect.stringContaining(`more than ${LARGE_LINES} lines:\n${files.join("\n")}\ndivide`);

  it("足したか変えたコードのファイルのうち、上限を超えるものだけを、長さと一緒に挙げる", () => {
    const { shell, commit } = repository();
    commit("Add a and b", { "src/a.ts": lines(LARGE_LINES), "src/b.ts": lines(LARGE_LINES) });
    expect(largeNotice(shell, "main")).toBeUndefined();
    commit("Lengthen b and add c", {
      "src/b.ts": lines(LARGE_LINES + 1),
      "src/C.svelte": `// a\n\n${lines(LARGE_LINES)}`,
    });
    expect(largeNotice(shell, "main")).toEqual(
      listed(`${LARGE_LINES + 2} src/C.svelte`, `${LARGE_LINES + 1} src/b.ts`),
    );
  });

  it("テストとコードでないファイルは挙げず、テストの道具は挙げる", () => {
    const { shell, commit } = repository();
    commit("Add files", {
      "src/a.test.ts": lines(LARGE_LINES + 1),
      "src/a.spec.js": lines(LARGE_LINES + 1),
      "src/test/a.ts": lines(LARGE_LINES + 1),
      "docs/a.md": lines(LARGE_LINES + 1),
      "package-lock.json": lines(LARGE_LINES + 1),
    });
    expect(largeNotice(shell, "main")).toEqual(listed(`${LARGE_LINES + 1} src/test/a.ts`));
  });

  it("前から長いファイルは、短くするか移すだけなら挙げず、長さを変えずに書き換えれば挙げる", () => {
    const { shell, git, commit } = repository();
    const long = lines(LARGE_LINES + 9);
    commit("Add files", { "a.ts": long, "b.ts": `b\n${long}`, "c.ts": `c\n${long}` });
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    // 使う人がこう設定していても、場所の変更を見分ける
    git("config", "diff.renames", "false");
    git("mv", "b.ts", "moved.ts");
    git("mv", "c.ts", "changed.ts");
    commit("Change files", { "a.ts": `b\n${lines(LARGE_LINES + 1)}`, "changed.ts": `d\n${long}` });
    expect(largeNotice(shell, "main")).toEqual(listed(`${LARGE_LINES + 10} changed.ts`));
  });
});
