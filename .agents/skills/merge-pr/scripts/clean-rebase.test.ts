import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { checkRebased, cleanRebase } from "./clean-rebase.ts";

// 載せ直した結果は git が決めるため、本物の git で確かめる
let repo: string;
let shell: Shell;
const git = (...args: string[]) => realShell.read("git", ["-C", repo, ...args]);

const numbers = Array.from({ length: 30 }, (_, i) => `${i + 1}`);
const write = (changes: Record<number, string>) =>
  writeFileSync(
    join(repo, "a"),
    numbers.map((line) => `${changes[Number(line)] ?? line}\n`).join(""),
  );
// start から、a の行を変えたコミットを作る
function commitOn(start: string, changes: Record<number, string>, message = "Change a"): string {
  git("checkout", "-q", "--detach", start);
  write(changes);
  git("commit", "-qam", message);
  return git("rev-parse", "HEAD");
}
const worktrees = () => git("worktree", "list").split("\n").length;

let start: string;
let approved: string;
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  repo = mkdtempSync(join(tmpdir(), "clean-rebase-"));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Alice");
  git("config", "user.email", "alice@example.com");
  // 動かす人の git の設定で落ちないようにする
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", "/dev/null");
  git("config", "merge.ff", "true");
  write({});
  git("add", "a");
  git("commit", "-qm", "Add a");
  start = git("rev-parse", "HEAD");
  approved = commitOn(start, { 10: "ten" });
  const inRepo = (cwd = repo) => cwd;
  shell = {
    ...realShell,
    read: (command, args, cwd) => realShell.read(command, args, inRepo(cwd)),
    attempt: (command, args, cwd) => realShell.attempt(command, args, inRepo(cwd)),
  };
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("cleanRebase", () => {
  it("base が近くの行を変えただけなら、載せ直したコミットを返し、checkout もブランチも動かさない", () => {
    const base = commitOn(start, { 8: "eight" });
    git("branch", "fix", approved);
    git("config", "rebase.updateRefs", "true");
    git("config", "color.ui", "always");
    const moved = cleanRebase(shell, approved, base);
    expect(git("show", `${moved}:a`)).toBe(
      numbers.map((line) => ({ 8: "eight", 10: "ten" })[Number(line)] ?? line).join("\n"),
    );
    expect(git("rev-parse", `${moved}^`)).toBe(base);
    expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/^1: /));
    expect([git("rev-parse", "HEAD"), git("rev-parse", "fix")]).toEqual([base, approved]);
    expect(worktrees()).toBe(1);
  });

  it("ぶつかれば、わけを添えて止め、worktree を残さない", () => {
    const base = commitOn(start, { 10: "TEN" });
    expect(() => cleanRebase(shell, approved, base)).toThrow(/ by hand, .*:\n[^]*CONFLICT .* in a/);
    expect(worktrees()).toBe(1);
  });

  it("同じ変更の一部が base にもあって、載せ直すと消えるなら、止める", () => {
    const both = commitOn(start, { 10: "ten", 20: "twenty" });
    const base = commitOn(start, { 20: "twenty" });
    expect(() => cleanRebase(shell, both, base)).toThrow("changes what it adds or removes");
  });

  it("git の hint は出さない(途中の rebase は残っていない)", () => {
    const base = commitOn(start, { 10: "TEN" });
    expect(() => cleanRebase(shell, approved, base)).not.toThrow("hint:");
    expect(() => cleanRebase(shell, approved, base)).toThrow("CONFLICT");
  });

  it("途中で止められたら、ぶつかったとは言わない", () => {
    const base = commitOn(start, { 8: "eight" });
    const attempt = () => ({ succeeded: false, output: "", stopped: true });
    expect(() => cleanRebase({ ...shell, attempt }, approved, base)).toThrow("stopped while");
  });

  it("画像のような、行のないファイルの違いも見る", () => {
    const withImage = (from: string, bytes: number[]) => {
      git("checkout", "-q", "--detach", from);
      writeFileSync(join(repo, "image"), Uint8Array.from(bytes));
      git("add", "image");
      git("commit", "-qm", "Add an image");
      return git("rev-parse", "HEAD");
    };
    const head = withImage(start, [0, 1]);
    const base = commitOn(start, { 8: "eight" });
    // 載せ直しの間に、違う画像になったことにする
    const other = withImage(base, [0, 2]);
    const read: Shell["read"] = (command, args, cwd) =>
      args.join() === "rev-parse,HEAD" ? other : shell.read(command, args, cwd);
    expect(() => cleanRebase({ ...shell, read }, head, base)).toThrow(
      "changes what it adds or removes",
    );
  });

  it("マージのコミットがあれば、止める", () => {
    const base = commitOn(start, { 20: "twenty" });
    git("checkout", "-q", "--detach", approved);
    git("merge", "-q", "--no-edit", commitOn(start, { 30: "thirty" }));
    git("merge", "-q", "--no-edit", approved);
    expect(() => cleanRebase(shell, git("rev-parse", "HEAD"), base)).toThrow("holds merge commits");
  });
});

describe("checkRebased", () => {
  it("承認されたコミットそのものなら、何も調べない", () => {
    expect(() => checkRebased(shell, approved, approved, "missing")).not.toThrow();
  });

  it("載せ直しただけなら、base がさらに進んでも、コミットの文が違っても、通す", () => {
    const two = commitOn(approved, { 10: "ten", 30: "thirty" });
    const base = commitOn(start, { 8: "eight" });
    const first = commitOn(base, { 8: "eight", 10: "ten" }, "Reworded");
    const head = commitOn(first, { 8: "eight", 10: "ten", 30: "thirty" });
    const latest = commitOn(base, { 8: "eight", 20: "twenty" });
    expect(() => checkRebased(shell, two, head, latest)).not.toThrow();
  });

  it("載せ直した後に中身が変わっていれば、止める", () => {
    const base = commitOn(start, { 8: "eight" });
    const head = commitOn(base, { 8: "eight", 10: "ten!" });
    expect(() => checkRebased(shell, approved, head, base)).toThrow("its content isn't what");
  });

  it("終わりの中身が同じでも、途中のコミットの中身が違えば、止める", () => {
    const between = commitOn(start, { 10: "secret" });
    const head = commitOn(between, { 10: "ten" });
    expect(() => checkRebased(shell, approved, head, start)).toThrow("its content isn't what");
  });

  it("載せ直すとぶつかるところにあれば、わけを添えて止める", () => {
    const base = commitOn(start, { 10: "TEN" });
    const head = commitOn(base, { 10: "ten" });
    expect(() => checkRebased(shell, approved, head, base)).toThrow(
      expect.objectContaining({
        message: `the head is ${head}, not the approved ${approved}, and no clean rebase of it`,
        cause: expect.objectContaining({ message: expect.stringContaining("CONFLICT") }),
      }),
    );
  });
});
