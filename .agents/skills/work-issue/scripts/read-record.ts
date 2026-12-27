// issue と PR の記録(本文・コメント・レビューの本文・レビューのコメント・コミット・差分の一覧)を、まとめて出す。
// PR を渡さなければ(新しい作業)、同じものを2度作らないよう、その issue にもう取りかかっている、開いた PR も出す
import { writeSync } from "node:fs";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { readList } from "../../../../scripts/github-list.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

const USAGE = `usage: node .claude/skills/work-issue/scripts/read-record.ts <issue> [<pr>]
  <issue>, <pr>: the number alone, such as 708`;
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
const OPEN_PULL_REQUESTS = ".[] | {number, title, body, author_association}";

interface OpenPullRequest {
  number: number;
  title: string;
  body: string | null;
  author_association: string;
}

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

// issue を閉じるか、その一部だと本文に書いた、開いた PR の一覧。
// GitHub が issue につなぐ PR には、main でないブランチに入るものと「Part of」のものが抜けるため、本文から探す。
// 「Part of #1, #2 and #3」のように並べた、2つ目からの issue も、「Part of step 2 of #1」も見つける。
// 誰でも PR を出せるため、書いた人とリポジトリの関わり(MEMBER、NONE 等)も出す
function openPullRequestsFor(shell: Shell, issue: string): string[] {
  const claim = new RegExp(
    `\\b(?:(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?|part of[^\\n.#]*) (?:#\\d+(?:,? and |, ))*#${issue}\\b`,
    "i",
  );
  const open = readList<OpenPullRequest>(
    shell,
    "pulls?state=open&per_page=100",
    OPEN_PULL_REQUESTS,
  );
  const lines = open.flatMap(({ number, title, body, author_association }) => {
    const words = body?.match(claim)?.[0];
    return words ? [`#${number} (${words}, by ${author_association}) ${title}`] : [];
  });
  if (lines.length === 0)
    return ['=== Open pull requests for this issue: none says "Closes" or "Part of"'];
  return [
    "=== Open pull requests for this issue: don't build the same again (work-issue, step 1)",
    ...lines,
  ];
}

// gh の出力はそのまま画面に流し、見出しは print で出す。gh が1つでも失敗すれば、そこで止めて false
// (コミットの数と開いた PR だけは、何も出さないうちに読み、読めなければ投げる)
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
  if (pr === undefined) {
    steps.push("", ...openPullRequestsFor(shell, issue));
  } else {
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

// 番号でないもの(#7、07、アドレス)も gh は読むが、PR の本文からは見つからず、「ない」と出てしまう
const isIssueAndPr = ({ positionals }: { positionals: string[] }): boolean =>
  [1, 2].includes(positionals.length) && positionals.every((each) => /^[1-9]\d*$/.test(each));

// 終わりの番号を返す
export function main(args: string[], shell: Shell, print: (line: string) => void): number {
  const read = readArgs({}, isIssueAndPr, args);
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
