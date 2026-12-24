// issue と PR の記録(本文・コメント・レビューの本文・レビューのコメント・コミット・差分の一覧)を、まとめて出す
import { writeSync } from "node:fs";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

const USAGE = "usage: node .claude/skills/work-issue/scripts/read-record.ts <issue> [<pr>]";
const COMMENTS = '(.comments[] | "--- \\(.author.login):\\n\\(.body)\\n")';
const ISSUE = `"\\(.title) [\\(.state)]\\n\\n\\(.body)\\n", ${COMMENTS}`;
const PR = `"\\(.title) [\\(.state)] \\(.headRefName)\\n\\n\\(.body)\\n", ${COMMENTS}`;
// 行へのコメントだけを付けたレビューや、ただの承認には、本文がない
const REVIEWS = '.[] | select(.body != "") | "--- \\(.user.login) [\\(.state)]:\\n\\(.body)\\n"';
const REVIEW_COMMENTS =
  '.[] | "\\(.path):\\(.line // .original_line) \\(.user.login): \\(.body)\\n"';
const COMMITS = '.[] | "\\(.sha[0:7]) \\(.commit.message | split("\\n")[0])"';

// PR に付いたものを、最後のページまで読む gh の引数(コミットだけは、GitHub が250件で止める)。
// gh pr view --json commits は使わない: 100件を超えた分を黙って落とす
function listOf(pr: string, kind: "reviews" | "comments" | "commits", filter: string): string[] {
  return ["api", `repos/{owner}/{repo}/pulls/${pr}/${kind}`, "--paginate", "--jq", filter];
}

// gh の出力はそのまま画面に流し、見出しは print で出す。gh が1つでも失敗すれば、そこで止めて false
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
      ["pr", "view", pr, "--json", "title,state,headRefName,body,comments", "--jq", PR],
      "",
      "=== Reviews",
      listOf(pr, "reviews", REVIEWS),
      "=== Review comments",
      listOf(pr, "comments", REVIEW_COMMENTS),
      "=== Commits",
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
  return readRecord(shell, print, issue, pr) ? 0 : 1;
}

if (import.meta.main) {
  // gh の出力と順が入れ替わらないよう、見出しは待たずに書き出す(パイプへの console.log は、後から書かれることがある)
  process.exitCode = main(process.argv.slice(2), realShell, (line) => writeSync(1, `${line}\n`));
}
