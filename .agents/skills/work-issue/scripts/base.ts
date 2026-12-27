// PR の入る先(base)のブランチを調べる。main か、マージを待つ別の PR のブランチ
import type { Shell } from "../../../../scripts/shell.ts";

export const MAIN = "main";

// PR の一覧から、フォークからのものを除く。gh の --head はブランチの名前だけを比べるので、ほかの人の同じ名前のブランチの PR も返る
const OWN = "map(select(.isCrossRepository | not))";

// head のブランチの、いちばん新しい PR の field。なければ空
export function pullRequestField(
  shell: Shell,
  head: string,
  state: "open" | "all",
  field: "number" | "baseRefName" | "state",
): string {
  const fields = `${field},isCrossRepository`;
  const query = ["--state", state, "--json", fields, "--jq", `${OWN} | .[0].${field} // empty`];
  return shell.read("gh", ["pr", "list", "--head", head, ...query]);
}

export function currentBranch(shell: Shell): string {
  const branch = shell.read("git", ["branch", "--show-current"]);
  if (!branch) throw new Error("no branch is checked out; finish the rebase in progress first");
  return branch;
}

// 今のブランチの base。PR を開く前は、setup-worktree.ts が upstream に残した、作り始めのブランチから決める
export function baseBranch(shell: Shell): string {
  const branch = currentBranch(shell);
  const base = pullRequestField(shell, branch, "open", "baseRefName");
  if (base) return base;

  const start = shell.read("git", [
    "for-each-ref",
    "--format=%(upstream:lstrip=3)",
    `refs/heads/${branch}`,
  ]);
  if (["", MAIN, branch].includes(start)) return MAIN;
  const state = pullRequestField(shell, start, "all", "state");
  if (state === "OPEN") return start;
  if (state === "MERGED") return MAIN;
  throw new Error(
    `this branch started from ${start}, which has no open or merged pull request; ` +
      "to open the pull request against main, run: git branch --set-upstream-to origin/main",
  );
}
