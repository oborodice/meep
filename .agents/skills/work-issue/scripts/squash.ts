// 使い方: node squash.ts
// fixup のコミット(git commit --fixup <commit>)を、それぞれの元のコミットにまとめる。
// rebase はコミットのときのフックを通らないため、まとめた後に、型・lint・書式を確かめる
import { fileURLToPath } from "node:url";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (!squash(realShell)) process.exit(1);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
