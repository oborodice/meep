// PR の入る先(base)のブランチを調べる。main か、マージを待つ別の PR のブランチ
import { readList } from "../../../../scripts/github-list.ts";
import { MAIN } from "../../../../scripts/main-branch.ts";
import type { Shell } from "../../../../scripts/shell.ts";

interface PullRequest {
  number: number;
  base: string;
  state: "open" | "closed";
  // マージされていなければ null
  merged_at: string | null;
  labels: string[];
}

// head のブランチの、いちばん新しい PR。なければ undefined。
// GitHub に head で絞らせると、持ち主の名前も要り、origin が前の持ち主の名前のままの clone では、黙って何も返らない。
// ほかの人の同じ名前のブランチ(フォーク)の PR は除く
export function pullRequestOf(
  shell: Shell,
  head: string,
  state: "open" | "all",
): PullRequest | undefined {
  const own = `select(.head.ref == ${JSON.stringify(head)} and .head.repo.id == .base.repo.id)`;
  const fields = "{number, base: .base.ref, state, merged_at, labels: [.labels[].name]}";
  const list = `pulls?state=${state}&per_page=100`;
  return readList<PullRequest>(shell, list, `.[] | ${own} | ${fields}`)[0];
}

export function currentBranch(shell: Shell): string {
  const branch = shell.read("git", ["branch", "--show-current"]);
  if (!branch) throw new Error("no branch is checked out; finish the rebase in progress first");
  return branch;
}

// 今のブランチの base。PR を開く前は、setup-worktree.ts が upstream に残した、作り始めのブランチから決める
export function baseBranch(shell: Shell): string {
  const branch = currentBranch(shell);
  const open = pullRequestOf(shell, branch, "open");
  if (open) return open.base;

  const start = shell.read("git", [
    "for-each-ref",
    "--format=%(upstream:lstrip=3)",
    `refs/heads/${branch}`,
  ]);
  if (["", MAIN, branch].includes(start)) return MAIN;
  const earlier = pullRequestOf(shell, start, "all");
  if (earlier?.state === "open") return start;
  if (earlier?.merged_at) return MAIN;
  throw new Error(
    `this branch started from ${start}, which has no open or merged pull request; ` +
      "to open the pull request against main, run: git branch --set-upstream-to origin/main",
  );
}
