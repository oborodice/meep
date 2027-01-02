// GitHub で何かが起きるのを待ち、起きたことを1行ずつ出して終わる。どうするかは決めず、動かした人に任せる。
// 見たものは git のフォルダのファイルに残し、次に動かすまでに起きたことも出す
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { readList, withTimeLimit } from "../../working-rules/scripts/github-list.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  type Ci,
  readCi,
  readFinishedChecks,
} from "../../working-rules/scripts/wait-for-checks.ts";

// 誰もが同じアカウントで書くため、見張りを動かす人が自分で書いた issue とコメントは、文の中のこの印で見分ける。
// 書く人への決まりは、SKILL.md の「4. Watch」にある(合わせて変える)
const OWN_MARK = "<!-- from the session -->";

const USAGE = `usage: node <skills>/work-milestone/scripts/watch.ts [<number of the milestone>]
Waits until something happens on GitHub, prints a line for each thing, and ends. Run it again to go on: it
then also prints what happened in between. It notices
- a pull request whose checks have finished, again for a new head or a rerun after a failure and, where the
  project doesn't name its required checks, whenever another check has finished
- a pull request that was merged
- an issue that was opened, and a comment on an issue (not on a pull request) that was written or edited, unless it holds
  ${OWN_MARK}
- an issue that joined or left the milestone, when one is given
What it has seen is in watch-<milestone or "all">.json in the git folder, so only one session at a time can watch
with the same argument. Without that file, it prints what it takes as known, and ends. When GitHub can't be read
then, it ends without trying again. Later runs say so once and try again. They end with the reason and exit code 1:
at once when GitHub refuses the sign-in, after more than an hour at the rate limit, and after about 10 minutes
otherwise, or about 25 when GitHub takes each request but doesn't answer within a minute.`;

// 1回に送るのは、4件と、checks の通っていない(必須の checks の名前がわからなければ、どの)開いた PR ごとに1件(題を読みに行くコメントがあれば、もう1件)。PR が10件でも1時間に1,120件で、GitHub の上限(5,000件)に収まる
const PAUSE_MS = 45_000;
// 続けてこれだけ読めなければ(約10分)、終わって、見えていないことを知らせる。動かした人は、終わるまで何も起きていないと思っている。
// GitHub が答えないだけなら、1回ごとに上限まで待つため、約25分になる。
// 短い通信の切れや GitHub の不調は待つ。
// 測って決めた数ではない: 早く終わりすぎても、もう一度動かすだけで済み、長すぎれば、その分だけ知らせが遅れる
export const GIVE_UP_TRIES = 14;
// GitHub の上限に達したときは、これだけ待つ(75分)。上限は1時間ごとに戻る
// https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
export const RATE_LIMIT_TRIES = 100;
// gh の言葉。上限は HTTP 403 か 429 で、番号では権限がないのと見分けられない
const RATE_LIMITED = /rate limit/i;
// 後のほうは、サインインしていないとき(知らないホストのときも gh auth login を勧めるため、その前の言葉から見る)。動いている間に渡されたトークンは変わらないため、待っても直らない
const SIGN_IN_REFUSED = /\(HTTP 401\)|please run: +gh auth login/;
const SIGN_IN_AGAIN =
  "GitHub refuses the sign-in, and waiting doesn't help. Once gh has a working one (gh auth login, or GH_TOKEN), start the watch again.";
// GitHub の一覧には、変更が時刻より遅れて出るため、前に見たところより前から読み直す。
// 10分の間、約2秒ごとに読んで測ると、遅れは10秒までだった(2027-01-01)。見落とすと気づけないため、余裕を広く取る
const OVERLAP_MS = 120_000;

const ISSUES =
  ".[] | {number, title, body, url: .html_url, created_at, updated_at, author_association, " +
  "isPullRequest: (.pull_request != null), merged_at: .pull_request.merged_at}";
const COMMENTS =
  ".[] | {id, body, url: .html_url, issue: .issue_url, updated_at, author_association}";
const MEMBERS = ".[] | select(.pull_request | not) | {number, title, url: .html_url}";
const PULLS = ".[] | {number, title, url: .html_url, base: .base.ref, head: .head.sha}";

// GitHub は、PR も issue の一覧に入れて返す
interface Issue {
  number: number;
  title: string;
  // 空なら null
  body: string | null;
  url: string;
  created_at: string;
  updated_at: string;
  author_association: string;
  isPullRequest: boolean;
  // マージされた PR でなければ null
  merged_at: string | null;
}
type Titled = Pick<Issue, "number" | "title" | "url">;
type Comment = Omit<Issue, "number" | "title" | "created_at" | "isPullRequest" | "merged_at"> & {
  id: number;
  issue: string;
};
type PullRequest = Titled & { base: string; head: string };

interface Known {
  // 見張り始めた時刻と、見た中で一番新しい変更の時刻。この PC の時計とずれないよう、どちらも GitHub のもの
  start: string;
  newest: string;
  // 出したことの key
  told: string[];
  // マイルストーンの issue
  members: Titled[];
}

// 起きたことの行と、同じことを2度出さないための key
type Notice = [key: string, line: string];

// 誰でも書ける題は、改行や、端末を操る文字、並びを変える文字を落とし、ほかの部分に見せかけられないよう最後に置く
const describe = (what: string, { number, title, url }: Titled) =>
  `${what}: #${number} ${url} ${title}`.replace(/[\s\p{C}]+/gu, " ").trim();

// 知らない人が印を書いて隠れられないよう、リポジトリに関わる人のものだけを信じる
const isOwn = ({ body, author_association }: Issue | Comment) =>
  ["OWNER", "MEMBER", "COLLABORATOR"].includes(author_association) && body?.includes(OWN_MARK);

function findInIssues(issues: Issue[], start: string): Notice[] {
  return issues.flatMap((issue) => {
    const { number, isPullRequest, created_at, merged_at } = issue;
    if (merged_at !== null && merged_at >= start) {
      return [[`merged ${number}`, describe("merged", issue)]];
    }
    if (isPullRequest || created_at < start || isOwn(issue)) return [];
    return [[`opened ${number}`, describe("issue opened", issue)]];
  });
}

const isOnPullRequest = ({ url }: Comment) => url.includes("/pull/");

function findInComments(shell: Shell, comments: Comment[], issues: Issue[], start: string) {
  return comments
    .filter((each) => !isOnPullRequest(each) && each.updated_at >= start && !isOwn(each))
    .map(({ id, url, issue, updated_at }): Notice => {
      const number = Number(issue.split("/").at(-1));
      // issue を読んだ直後に書かれたコメントと、直されただけのコメントでは、issue が一覧にない
      const title =
        issues.find((each) => each.number === number)?.title ??
        shell.read("gh", ["api", `repos/{owner}/{repo}/issues/${number}`, "--jq", ".title"]);
      return [`comment ${id} ${updated_at}`, describe("comment", { number, title, url })];
    });
}

function findChecks(shell: Shell, ci: Ci, told: string[]): Notice[] {
  return readList<PullRequest>(shell, "pulls?state=open&per_page=100", PULLS).flatMap((pull) => {
    const passed = `checks ${pull.number} ${pull.head}`;
    if (Array.isArray(ci) && told.includes(passed)) return [];
    const finished = readFinishedChecks(shell, ci, pull.base, pull.head);
    if (!finished) return [];
    const { all, failed } = finished;
    const result = `checks ${failed.length === 0 ? "passed" : "failed"} at ${pull.head.slice(0, 7)}`;
    // 動かし直した check は番号が変わるため、また落ちても出る。
    // 必須のものの名前がわからなければ、後から別の check が出ることがあるので、全部の番号で見分け、通った後も見続ける
    const key = [passed, ...(Array.isArray(ci) ? failed : all).map(({ id }) => id)].join(" ");
    return [[key, describe(result, pull)]];
  });
}

const readMembers = (shell: Shell, milestone: string | undefined): Titled[] =>
  milestone === undefined
    ? []
    : readList(shell, `issues?milestone=${milestone}&state=all&per_page=100`, MEMBERS);

const without = (all: Titled[], others: Titled[]) =>
  all.filter(({ number }) => !others.some((other) => other.number === number));

// 1回見て、known の後に起きたことの行と、それも入れた新しい known を返す
function look(shell: Shell, ci: Ci, milestone: string | undefined, known: Known) {
  const { start, newest, told } = known;
  const since = new Date(Date.parse(newest) - OVERLAP_MS).toISOString();
  // newest は issue の時刻で決めるため、issue を先に読む。後に読むと、2つの間(PC が眠れば長い)に書かれたコメントを飛ばす
  const issues = readList<Issue>(shell, `issues?state=all&since=${since}&per_page=100`, ISSUES);
  const comments = readList<Comment>(
    shell,
    `issues/comments?since=${since}&per_page=100`,
    COMMENTS,
  );
  const notices = [
    ...findInIssues(issues, start),
    ...findInComments(shell, comments, issues, start),
    ...findChecks(shell, ci, told),
  ].filter(([key]) => !told.includes(key));
  const members = readMembers(shell, milestone);
  const lines = [
    ...notices.map(([, line]) => line),
    ...without(members, known.members).map((issue) => describe("joined the milestone", issue)),
    ...without(known.members, members).map((issue) => describe("left the milestone", issue)),
  ];
  const now: Known = {
    start,
    newest: [newest, ...issues.map(({ updated_at }) => updated_at)].toSorted().at(-1)!,
    told: [...told, ...notices.map(([key]) => key)],
    members,
  };
  return { lines, now };
}

// 出してから残す。間で止められたら、次にもう一度出る。書く途中で止められても、壊れたファイルは残らない
function tell(lines: string[], file: string, known: Known): void {
  for (const line of lines) console.log(line);
  writeFileSync(`${file}.new`, JSON.stringify(known));
  renameSync(`${file}.new`, file);
}

// 読めなければ、引数やサインインが違うことがあるため、待たずに投げる
function firstRun(shell: Shell, ci: Ci, milestone: string | undefined, file: string): void {
  const path = "repos/{owner}/{repo}/issues?state=all&sort=updated&per_page=1";
  // issue が1つもなければ、空が返る。1970年の初めを since に渡すと、GitHub は issue を1つも返さない
  const start = shell.read("gh", ["api", path, "--jq", ".[].updated_at"]) || "2000-01-01T00:00:00Z";
  const members = readMembers(shell, milestone);
  const { lines, now } = look(shell, ci, milestone, { start, newest: start, told: [], members });
  const scope =
    milestone === undefined ? "" : `, ${members.length} issues in the milestone (closed ones too)`;
  tell([`First run. Taken as known: all up to ${start}${scope}`, ...lines], file, now);
}

async function watch(
  shell: Shell,
  ci: Ci,
  milestone: string | undefined,
  file: string,
  pause: () => Promise<void>,
): Promise<void> {
  let known: Known = JSON.parse(readFileSync(file, "utf8"));
  for (let failures = 0; ; await pause()) {
    let seen: ReturnType<typeof look>;
    try {
      seen = look(shell, ci, milestone, known);
    } catch (error) {
      failures += 1;
      const reason = failureText(error);
      const tries = RATE_LIMITED.test(reason) ? RATE_LIMIT_TRIES : GIVE_UP_TRIES;
      if (SIGN_IN_REFUSED.test(reason) || failures >= tries) throw error;
      // 途中で止める人にも、見えていないことがわかるように
      if (failures === 1) printFailure(error);
      continue;
    }
    failures = 0;
    known = seen.now;
    tell(seen.lines, file, known);
    if (seen.lines.length > 0) return;
  }
}

// findCi は、プロジェクトの CI を読む。終わりの番号を返す
export async function main(
  args: string[],
  shell: Shell,
  pause: () => Promise<void>,
  findCi: () => Ci,
): Promise<number> {
  const read = readArgs(
    {},
    ({ positionals }) =>
      positionals.length <= 1 && positionals.every((each) => /^[1-9]\d*$/.test(each)),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const [milestone] = read.positionals;
  try {
    // どの worktree から動かしても、同じファイルになる
    const where = ["rev-parse", "--path-format=absolute", "--git-common-dir"];
    const file = join(shell.read("git", where), `watch-${milestone ?? "all"}.json`);
    const limited = withTimeLimit(shell);
    if (existsSync(file)) await watch(limited, findCi(), milestone, file, pause);
    else firstRun(limited, findCi(), milestone, file);
    return 0;
  } catch (error) {
    printFailure(error);
    if (SIGN_IN_REFUSED.test(failureText(error))) console.error(SIGN_IN_AGAIN);
    return 1;
  }
}

if (import.meta.main) {
  const pause = () => setTimeout(PAUSE_MS);
  process.exitCode = await main(process.argv.slice(2), realShell, pause, readCi);
}
