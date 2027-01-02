// ブランチを公開のリポジトリに出してよいかの印。setup-worktree.ts が付け、publish.ts が push の前に確かめる。
// 印は、この clone の git の設定(branch.<ブランチ>.*)に置く。どの worktree からも見え、ブランチの名前を変えても付いていく。
// ほかの名前のブランチや別の clone に移したコミットには付いていかないので、印がないときは、
// もう origin に出ているブランチのほかは、出してよいとはみなさない
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { currentBranch, openPullRequestOf } from "./base.ts";

const SECTION = "<skills>/work-issue/severe-flaw.md";

const setting = (branch: string) => `branch.${branch}.mayBePublic`;

export function recordMayBePublic(
  shell: Shell,
  top: string,
  branch: string,
  mayBePublic: boolean,
): void {
  shell.read("git", ["-C", top, "config", "--local", setting(branch), String(mayBePublic)]);
}

// 今のブランチを出してよいと分からなければ、止める
export function checkMayBePublic(shell: Shell): void {
  const branch = currentBranch(shell);
  // 印のあるほかのブランチに名前を重ねると(git branch -M)、印は2つ並ぶ。1つでも false なら、出さない
  const { output } = shell.attempt("git", ["config", "--local", "--get-all", setting(branch)]);
  const marks = output.split("\n").filter(Boolean);
  if (marks.includes("false")) {
    throw new Error(
      `nothing was pushed: ${branch} holds the fix of a severe security flaw, ` +
        "and pushing it here shows the flaw to everyone. " +
        "Until the maintainer says to publish this fix, it goes only to the advisory's private fork; " +
        `after that, add --make-public to each run (${SECTION})`,
    );
  }
  if (marks.length > 0 && marks.every((mark) => mark === "true")) return;
  // origin にあるか、開いた PR があれば、もう出ている。
  // 既定のブランチはいつも origin にあるので、そこに誤って足したコミットまで、出してよいとはみなさない。
  // fork という remote(fork.ts)は見ない: 重い脆弱性の修正を入れる非公開のフォークを、誰かがそう名付けているかもしれない
  const onOrigin = ["show-ref", "-q", "--verify", `refs/remotes/origin/${branch}`];
  if (branch !== defaultBranch(shell) && shell.succeeds("git", onOrigin)) return;
  if (openPullRequestOf(shell, branch)) return;
  throw new Error(
    `nothing was pushed: it isn't recorded here whether ${branch} may be public, ` +
      "as when setup-worktree.ts didn't make it, or its commits came from another branch or clone. " +
      "If nothing in it is about a security flaw that is or may be severe, add --make-public; " +
      `otherwise that waits until the maintainer says to publish the fix (${SECTION})`,
  );
}
