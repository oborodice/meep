// squash.ts と publish.ts が、ブランチを origin/main の上に載せ直す部品
import type { Shell } from "../../../../scripts/shell.ts";

const CHECKS = ["check", "lint", "format:check"];

// git に args を渡して origin/main の上へ rebase する。ぶつかれば、rebase を途中のまま残し、ぶつかったファイルを挙げて止める
export function rebaseOntoMain(shell: Shell, args: string[]): void {
  try {
    shell.read("git", args);
  } catch (error) {
    const conflicts = shell.read("git", ["diff", "--name-only", "--diff-filter=U"]);
    // ぶつかったのでなければ(未コミットの変更など)、git の言葉のまま止める
    if (!conflicts) throw error;
    throw new Error(
      `the rebase onto origin/main stopped on conflicts in:\n${conflicts}\n` +
        "resolve them, run git rebase --continue, then run this script again",
    );
  }
}

// rebase はコミットのときのフックを通らないため、型・lint・書式を確かめ直す。
// 全部通れば true。最初に落ちた確かめで止める
export function passesChecks(shell: Shell): boolean {
  return CHECKS.every((script) => shell.run("npm", ["run", "-s", script]));
}
