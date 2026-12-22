// fixup のコミット(git commit --fixup <commit>)を、それぞれの元のコミットにまとめる。
// rebase はコミットのときのフックを通らないため、まとめた後に、型・lint・書式を確かめる
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

const USAGE = "usage: node .claude/skills/work-issue/scripts/squash.ts";
const CHECKS = ["check", "lint", "format:check"];

// まとめて確かめが全部通れば true。最初に落ちた確かめで止める
export function squash(shell: Shell): boolean {
  // rebase は、コミットしていない変更があると始まらない。退避(stash)は、ほかの worktree と共有のため使わない
  if (shell.read("git", ["status", "--porcelain"])) {
    throw new Error("commit or discard the remaining changes first");
  }
  // 並びを開くエディタの代わりに、何もしないコマンド(:)を渡し、autosquash の並びのまま進める
  shell.read("git", ["-c", "sequence.editor=:", "rebase", "-q", "--autosquash", "origin/main"]);
  shell.run("git", ["log", "--oneline", "origin/main.."]);
  return CHECKS.every((script) => shell.run("npm", ["run", "-s", script]));
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    return squash(shell) ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
