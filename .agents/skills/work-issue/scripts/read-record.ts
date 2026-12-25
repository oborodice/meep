// issue と PR の記録(本文・コメント・レビューの本文・レビューのコメント・コミット・差分の一覧)を、まとめて出す
import { writeSync } from "node:fs";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

const USAGE = "usage: node .claude/skills/work-issue/scripts/read-record.ts <issue> [<pr>]";
// アドレスの終わりの番号は、コメントを書き直すときに要る
const COMMENTS = '(.comments[] | "--- \\(.author.login) \\(.url):\\n\\(.body)\\n")';
const ISSUE = `"\\(.title) [\\(.state)]\\n\\n\\(.body)\\n", ${COMMENTS}`;
const PR = `"\\(.title) [\\(.state)] \\(.headRefName) into \\(.baseRefName)\\n\\n\\(.body)\\n", ${COMMENTS}`;
// 行へのコメントだけを付けたレビューや、ただの承認には、本文がない
const REVIEWS = '.[] | select(.body != "") | "--- \\(.user.login) [\\(.state)]:\\n\\(.body)\\n"';
const REVIEW_COMMENTS =
  '.[] | "\\(.path):\\(.line // .original_line) \\(.user.login): \\(.body)\\n"';
const COMMITS = '.[] | "\\(.sha[0:7]) \\(.commit.message | split("\\n")[0])"';
// GitHub は、PR のコミットの一覧を、新しい方からこの件数で黙って切る
export const MAX_COMMITS = 250;

// PR に付いたものを、最後のページまで読む gh の引数。
// gh pr view --json commits は使わない: 100件を超えた分を黙って落とす
function listOf(pr: string, kind: "reviews" | "comments" | "commits", filter: string): string[] {
  return ["api", `repos/{owner}/{repo}/pulls/${pr}/${kind}`, "--paginate", "--jq", filter];
}

// コミットの一覧から抜けるものがあれば、それを知らせる行。なければ空
function missingCommitsNotice(shell: Shell, pr: string): string[] {
  const total = Number(
    shell.read("gh", ["api", `repos/{owner}/{repo}/pulls/${pr}`, "--jq", ".commits"]),
  );
  if (total <= MAX_COMMITS) return [];
  const missing = total - MAX_COMMITS;
  return [
    `(GitHub lists only the newest ${MAX_COMMITS} of ${total} commits; missing: the oldest ${missing})`,
  ];
}

// gh の出力はそのまま画面に流し、見出しは print で出す。gh が1つでも失敗すれば、そこで止めて false
// (コミットの数だけは、何も出さないうちに読み、読めなければ投げる)
export function readRecord(
  shell: Shell,
  print: (line: string) => void,
  issue: string,
  pr?: string,
): boolean {
  const steps: (string | string[])[] = [
    `=== Issue #${issue}`,
    ["issue", "view", issue, "--json", "title,state,body,comments", "--jq", ISSUE],
  ];
  if (pr) {
    steps.push(
      "",
      `=== Pull request #${pr}`,
      ["pr", "view", pr, "--json", "title,state,headRefName,baseRefName,body,comments", "--jq", PR],
      "",
      "=== Reviews",
      listOf(pr, "reviews", REVIEWS),
      "=== Review comments",
      listOf(pr, "comments", REVIEW_COMMENTS),
      "=== Commits",
      ...missingCommitsNotice(shell, pr),
      listOf(pr, "commits", COMMITS),
      "",
      "=== Files",
      ["pr", "diff", pr, "--name-only"],
    );
  }
  return steps.every((step) => {
    if (typeof step !== "string") return shell.run("gh", step);
    print(step);
    return true;
  });
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell, print: (line: string) => void): number {
  const read = readArgs({}, (parsed) => [1, 2].includes(parsed.positionals.length), args);
  if ("help" in read) return showUsage(USAGE, read);
  const { positionals } = read;
  const [issue, pr] = positionals as [string, string?];
  try {
    return readRecord(shell, print, issue, pr) ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // gh の出力と順が入れ替わらないよう、見出しは待たずに書き出す(パイプへの console.log は、後から書かれることがある)
  process.exitCode = main(process.argv.slice(2), realShell, (line) => writeSync(1, `${line}\n`));
}
