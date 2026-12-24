// issue と PR の記録(本文・コメント・レビューのコメント・コミット・差分の一覧)を、まとめて出す
import { writeSync } from "node:fs";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

const USAGE = "usage: node .claude/skills/work-issue/scripts/read-record.ts <issue> [<pr>]";
const COMMENTS = '(.comments[] | "--- \\(.author.login):\\n\\(.body)\\n")';
const ISSUE = `"\\(.title) [\\(.state)]\\n\\n\\(.body)\\n", ${COMMENTS}`;
const PR = `"\\(.title) [\\(.state)] \\(.headRefName)\\n\\n\\(.body)\\n", ${COMMENTS}`;
const REVIEW_COMMENTS =
  '.[] | "\\(.path):\\(.line // .original_line) \\(.user.login): \\(.body)\\n"';
const COMMITS = '.commits[] | "\\(.oid[0:7]) \\(.messageHeadline)"';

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
      "=== Review comments",
      ["api", `repos/{owner}/{repo}/pulls/${pr}/comments`, "--paginate", "--jq", REVIEW_COMMENTS],
      "=== Commits",
      ["pr", "view", pr, "--json", "commits", "--jq", COMMITS],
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
