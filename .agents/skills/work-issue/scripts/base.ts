// PR の入る先(base)のブランチを調べる。既定のブランチか、マージを待つ別の PR のブランチ
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { readList } from "../../working-rules/scripts/github-list.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { findFork } from "./fork.ts";

interface PullRequest {
  number: number;
  base: string;
  state: "open" | "closed";
  // マージされていなければ null
  merged_at: string | null;
  labels: string[];
}

// このリポジトリのブランチからの PR だけを選ぶ、jq の条件
const FROM_HERE = ".head.repo.id == .base.repo.id";

// head のブランチの、いちばん新しい PR。なければ undefined。
// GitHub に head で絞らせると、持ち主の名前も要り、origin が前の持ち主の名前のままの clone では、黙って何も返らない。
// ほかのリポジトリの同じ名前のブランチの PR は、from の条件で除く
function pullRequestOf(
  shell: Shell,
  head: string,
  from: string,
  state: "open" | "all",
): PullRequest | undefined {
  const own = `select(.head.ref == ${JSON.stringify(head)} and ${from})`;
  const fields = "{number, base: .base.ref, state, merged_at, labels: [.labels[].name]}";
  const list = `pulls?state=${state}&per_page=100`;
  return readList<PullRequest>(shell, list, `.[] | ${own} | ${fields}`)[0];
}

// この clone で作業する branch の、開いた PR。フォークから出す人のものは、そのフォークからの PR
export function openPullRequestOf(shell: Shell, branch: string): PullRequest | undefined {
  const fork = findFork(shell);
  // GitHub は名前の大文字と小文字を区別しない。消されたフォークの PR では、repo が null になる
  const from = fork
    ? `(.head.repo.full_name // "" | ascii_downcase) == ${JSON.stringify(fork.repository.toLowerCase())}`
    : FROM_HERE;
  return pullRequestOf(shell, branch, from, "open");
}

export function currentBranch(shell: Shell): string {
  const branch = shell.read("git", ["branch", "--show-current"]);
  if (!branch) throw new Error("no branch is checked out; finish the rebase in progress first");
  return branch;
}

// 今のブランチの base。PR を開く前は、setup-worktree.ts が upstream に残した、作り始めのブランチから決める
export function baseBranch(shell: Shell): string {
  const branch = currentBranch(shell);
  const open = openPullRequestOf(shell, branch);
  if (open) return open.base;

  const start = shell.read("git", [
    "for-each-ref",
    "--format=%(upstream:lstrip=3)",
    `refs/heads/${branch}`,
  ]);
  const trunk = defaultBranch(shell);
  if (["", trunk, branch].includes(start)) return trunk;
  const earlier = pullRequestOf(shell, start, FROM_HERE, "all");
  if (earlier?.state === "open") return start;
  if (earlier?.merged_at) return trunk;
  throw new Error(
    `this branch started from ${start}, which has no open or merged pull request; ` +
      `to open the pull request against ${trunk}, run: git branch --set-upstream-to origin/${trunk}`,
  );
}
