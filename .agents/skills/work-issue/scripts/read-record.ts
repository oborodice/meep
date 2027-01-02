// issue と PR の記録(本文・コメント・レビューの本文・レビューのコメント・コミット・差分の一覧)を、まとめて出す。
// PR を渡さなければ(新しい作業)、同じものを2度作らないよう、
// その issue にもう取りかかっている、開いた PR と、その一部を済ませた、マージされた PR も出す
import { writeSync } from "node:fs";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { readList } from "../../working-rules/scripts/github-list.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/work-issue/scripts/read-record.ts <issue> [<pr>]
  <issue>, <pr>: the number alone, such as 708`;
// 日付は、その後に変わったコードがあるかを見るときに、アドレスの終わりの番号は、コメントを書き直すときに要る
const COMMENTS = '.[] | "--- \\(.user.login) \\(.created_at) \\(.html_url):\\n\\(.body)\\n"';
const ISSUE = '"\\(.title) [\\(.state), opened \\(.created_at)]\\n\\n\\(.body // "")\\n"';
const PR =
  '"\\(.title) [\\(if .merged then "merged" else .state end)] \\(.head.ref) into \\(.base.ref)\\n\\n\\(.body // "")\\n"';
// 行へのコメントだけを付けたレビューや、ただの承認には、本文がない
const REVIEWS = '.[] | select(.body != "") | "--- \\(.user.login) [\\(.state)]:\\n\\(.body)\\n"';
const REVIEW_COMMENTS =
  '.[] | "\\(.path):\\(.line // .original_line) \\(.user.login): \\(.body)\\n"';
const COMMITS = '.[] | "\\(.sha[0:7]) \\(.commit.message | split("\\n")[0])"';
// GitHub は、PR のコミットの一覧を、新しい方からこの件数で黙って切る
export const MAX_COMMITS = 250;
const FILES = ".[].filename";
const PULL_REQUESTS = ".[] | {number, title, body, author_association, state, merged_at}";

interface PullRequest {
  number: number;
  title: string;
  body: string | null;
  author_association: string;
  state: "open" | "closed";
  // マージされていなければ null
  merged_at: string | null;
}

// path(repos/{owner}/{repo}/ より後)の1つを読む gh の引数
const oneOf = (path: string, filter: string): string[] => [
  "api",
  `repos/{owner}/{repo}/${path}`,
  "--jq",
  filter,
];

// path の一覧を、最後のページまで読む gh の引数
const listOf = (path: string, filter: string): string[] => [
  "api",
  `repos/{owner}/{repo}/${path}?per_page=100`,
  "--paginate",
  "--jq",
  filter,
];

// コミットの一覧から抜けるものがあれば、それを知らせる行。なければ空
function missingCommitsNotice(shell: Shell, pr: string): string[] {
  const total = Number(shell.read("gh", oneOf(`pulls/${pr}`, ".commits")));
  if (total <= MAX_COMMITS) return [];
  const missing = total - MAX_COMMITS;
  return [
    `(GitHub lists only the newest ${MAX_COMMITS} of ${total} commits; missing: the oldest ${missing})`,
  ];
}

// text のうち、issue を閉じるか、その一部だと言っている言葉。なければ undefined。
// 「Part of #1, #2 and #3」のように並べた、2つ目からの issue も、「Part of step 2 of #1」も見つける
function claimOn(issue: string, text: string): string | undefined {
  const claim = new RegExp(
    `\\b(?:(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?|part of[^\\n.#]*) (?:#\\d+(?:,? and |, ))*#${issue}\\b`,
    "i",
  );
  return text.match(claim)?.[0];
}

// 本文の、最初の見出しより前
const opening = (body: string) => body.split(/^## /m, 1)[0] ?? "";

// 誰でも PR を出せるため、書いた人とリポジトリの関わり(MEMBER、NONE 等)も出す
const describePullRequest = ({ number, title, author_association }: PullRequest, words: string) =>
  `#${number} (${words}, by ${author_association}) ${title}`;

// issue を閉じるか、その一部だと本文に書いた、開いた PR と、マージされた PR の一覧。
// GitHub が issue につなぐ PR には、既定でないブランチに入るものと「Part of」のものが抜けるため、本文から探す。
// マージされたものは増えていく一方で、説明の中でほかの issue の番号に触れたものも混ざるため、
// テンプレートが「Closes」を書かせる、最初の見出しより前だけを見る
function pullRequestsFor(shell: Shell, issue: string): string[] {
  const all = readList<PullRequest>(shell, "pulls?state=all&per_page=100", PULL_REQUESTS);
  const claiming = (pullRequests: PullRequest[], textOf: (body: string) => string) =>
    pullRequests.flatMap((each) => {
      const words = claimOn(issue, textOf(each.body ?? ""));
      return words ? [describePullRequest(each, words)] : [];
    });
  const open = claiming(
    all.filter(({ state }) => state === "open"),
    (body) => body,
  );
  const merged = claiming(
    all.filter(({ merged_at }) => merged_at !== null),
    opening,
  );
  return [
    open.length === 0
      ? '=== Open pull requests for this issue: none says "Closes" or "Part of"'
      : "=== Open pull requests for this issue: don't build the same again (work-issue, step 1)",
    ...open,
    merged.length === 0
      ? '=== Merged pull requests for this issue: none says "Closes" or "Part of" before its first heading'
      : "=== Merged pull requests for this issue: look on the default branch for what they already did (work-issue, step 1)",
    ...merged,
  ];
}

// gh の出力はそのまま画面に流し、見出しは print で出す。gh が1つでも失敗すれば、そこで止めて false
// (コミットの数と PR の一覧だけは、何も出さないうちに読み、読めなければ投げる)
export function readRecord(
  shell: Shell,
  print: (line: string) => void,
  issue: string,
  pr?: string,
): boolean {
  const steps: (string | string[])[] = [
    `=== Issue #${issue}`,
    oneOf(`issues/${issue}`, ISSUE),
    listOf(`issues/${issue}/comments`, COMMENTS),
  ];
  if (pr === undefined) {
    steps.push("", ...pullRequestsFor(shell, issue));
  } else {
    steps.push(
      "",
      `=== Pull request #${pr}`,
      oneOf(`pulls/${pr}`, PR),
      // 行に付けていないコメントは、GitHub では issue のコメントに入る
      listOf(`issues/${pr}/comments`, COMMENTS),
      "",
      "=== Reviews",
      listOf(`pulls/${pr}/reviews`, REVIEWS),
      "=== Review comments",
      listOf(`pulls/${pr}/comments`, REVIEW_COMMENTS),
      "=== Commits",
      ...missingCommitsNotice(shell, pr),
      listOf(`pulls/${pr}/commits`, COMMITS),
      "",
      "=== Files",
      listOf(`pulls/${pr}/files`, FILES),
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
