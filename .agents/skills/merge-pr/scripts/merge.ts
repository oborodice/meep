// 承認された PR を main へマージする。承認されたコミットは引数で受け取り、承認そのものは探さない。
// 確かめが1つでも外れたら、わけを言って止まる。main が進んでいたら、載せ直して CI を待つ
import { setImmediate, setTimeout } from "node:timers/promises";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { fetchOrigin } from "../../../../scripts/fetch-origin.ts";
import { readList } from "../../../../scripts/github-list.ts";
import { sendToGitHub } from "../../../../scripts/github-send.ts";
import { MAIN } from "../../../../scripts/main-branch.ts";
import { main as printConflicts } from "../../../../scripts/pr-conflicts.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { CHECKS_PAUSE_MS, waitForChecks } from "../../../../scripts/wait-for-checks.ts";
import { mainCheckout } from "../../../../scripts/worktree.ts";
import { closedIssues } from "./closed-issues.ts";
import { moveOntoMain } from "./onto-main.ts";

const USAGE = `usage: node .claude/skills/merge-pr/scripts/merge.ts [--closes <issue>]… [--author <email>]… [--skip-main-ci] <pr> <approved commit>
Merges an approved pull request into ${MAIN} with a merge commit, or stops with the reason. When ${MAIN}
has moved, it first rebases the branch, pushes it and waits for CI. It ends with 0 once the pull
request is merged, also when something after the merge failed.
<approved commit> is the full commit that was approved.
--closes names an issue, by its number, that the merge may close. Without it, none may be closed.
--author lets in commits by someone else than whoever opened the pull request.
--skip-main-ci doesn't ask that ${MAIN}'s own CI passed: for a pull request that repairs ${MAIN}, or when
CI never ran on its last commit.`;

const PULL_REQUEST =
  "{title, body, state, merged, draft, author: .user.login, base: .base.ref, " +
  "repository: .base.repo.full_name, branch: .head.ref, " +
  "isFromHere: (.head.repo.id == .base.repo.id), head: .head.sha}";
const COMMITS =
  ".commits[] | {sha, login: .author.login, name: .commit.author.name, " +
  "email: .commit.author.email, message: .commit.message}";

interface PullRequest {
  title: string;
  // 空なら null
  body: string | null;
  state: "open" | "closed";
  merged: boolean;
  draft: boolean;
  author: string;
  base: string;
  repository: string;
  branch: string;
  // フォークからでない
  isFromHere: boolean;
  head: string;
}

interface Commit {
  sha: string;
  // メールアドレスが GitHub のアカウントのものでなければ null
  login: string | null;
  name: string;
  email: string;
  message: string;
}

interface Allowed {
  // 閉じてよい issue の番号
  issues: string[];
  // PR を開いた人のほかに、コミットしてよい人のメールアドレス
  authors: string[];
}

function checkState(pr: PullRequest, approved: string): void {
  if (pr.merged) throw new Error("the pull request is merged already");
  if (pr.state === "closed") throw new Error("the pull request is closed");
  if (pr.draft) throw new Error("the pull request is a draft");
  if (pr.base !== MAIN) throw new Error(`the pull request goes into ${pr.base}, not ${MAIN}`);
  if (pr.head !== approved) {
    throw new Error(`the head is ${pr.head}, not the approved ${approved}`);
  }
}

function checkAuthors(pr: PullRequest, commits: Commit[], allowed: Allowed): void {
  const others = commits.filter(
    ({ login, email }) => login !== pr.author && !allowed.authors.includes(email),
  );
  if (others.length === 0) return;
  const lines = others.map(({ sha, name, email }) => `${sha.slice(0, 7)} ${name} <${email}>`);
  throw new Error([`these commits aren't by ${pr.author}:`, ...lines].join("\n"));
}

function checkClosedIssues(pr: PullRequest, commits: Commit[], allowed: Allowed): void {
  // 題は、マージのコミットの文になる
  const texts = [pr.title, pr.body ?? "", ...commits.map(({ message }) => message)];
  const mayClose = allowed.issues.map((issue) => `#${issue}`);
  const others = closedIssues(texts, pr.repository).filter((issue) => !mayClose.includes(issue));
  if (others.length > 0) {
    throw new Error(`the merge would also close ${others.join(", ")}`);
  }
}

// PR を確かめて返す
function checkPullRequest(
  shell: Shell,
  number: string,
  approved: string,
  allowed: Allowed,
): PullRequest {
  const read = ["api", `repos/{owner}/{repo}/pulls/${number}`, "--jq", PULL_REQUEST];
  const pr: PullRequest = JSON.parse(shell.read("gh", read));
  checkState(pr, approved);
  // PR のコミットの一覧は、250個までしか返らない。比べる方なら、全部返る
  const range = `compare/${MAIN}...${approved}?per_page=100`;
  const commits = readList<Commit>(shell, range, COMMITS);
  checkAuthors(pr, commits, allowed);
  checkClosedIssues(pr, commits, allowed);
  return pr;
}

async function requirePassed(
  shell: Shell,
  name: string,
  commit: string,
  pause: () => Promise<void>,
): Promise<void> {
  console.log(`Waiting for CI on ${name} (${commit})`);
  const { passed, report } = await waitForChecks(shell, MAIN, commit, pause);
  if (!passed) throw new Error([`CI didn't pass on ${name}:`, ...report].join("\n"));
}

function fetchMain(shell: Shell): string {
  fetchOrigin(shell, [`refs/heads/${MAIN}`]);
  return shell.read("git", ["rev-parse", `origin/${MAIN}`]);
}

// 今の main と一緒に CI を通ったコミットを返す。CI を待つ間に main が進めば、やり直す
async function passWithMain(
  shell: Shell,
  { branch, isFromHere, head: approved }: PullRequest,
  asksMainCi: boolean,
  pause: () => Promise<void>,
  makeTemp?: () => string,
): Promise<string> {
  let head = approved;
  let latest = fetchMain(shell);
  while (true) {
    const main = latest;
    if (asksMainCi) await requirePassed(shell, MAIN, main, pause);
    if (!shell.succeeds("git", ["merge-base", "--is-ancestor", main, head])) {
      if (!isFromHere) {
        throw new Error(`${MAIN} has moved, and only the fork's owner can rebase ${branch}`);
      }
      head = moveOntoMain(shell, branch, head, makeTemp);
      console.log(
        `Rebased onto ${MAIN} with the same content. To run this again, give ${head} as the approved commit`,
      );
    }
    await requirePassed(shell, branch, head, pause);
    latest = fetchMain(shell);
    if (latest === main) return head;
  }
}

interface Stacked {
  number: number;
  title: string;
}

// このブランチに入る、開いた PR。マージでブランチが消えると、GitHub が入る先を main に変えるため、マージの前に読む
function readStacked(shell: Shell, { branch, isFromHere }: PullRequest): Stacked[] {
  if (!isFromHere) return [];
  const filter = `.[] | select(.base.ref == ${JSON.stringify(branch)}) | {number, title}`;
  return readList<Stacked>(shell, "pulls?state=open&per_page=100", filter);
}

// 元の checkout を新しい main に進める。ほかのブランチで作業中なら、触らない
function updateCheckout(shell: Shell): void {
  const top = mainCheckout(shell);
  const branch = shell.read("git", ["-C", top, "branch", "--show-current"]);
  // 空は、ブランチを取り出していない checkout(クラウドのセッション)
  if (!["", MAIN].includes(branch)) {
    console.log(`${top} is on ${branch} and was left as it is`);
    return;
  }
  shell.read("git", ["-C", top, "merge", "-q", "--ff-only", `origin/${MAIN}`]);
  console.log(`${top} is up to date with ${MAIN}`);
}

// マージは済んでいるので、失敗しても、出して次へ進む
function finish(shell: Shell, stacked: Stacked[]): void {
  try {
    fetchMain(shell);
    updateCheckout(shell);
  } catch (error) {
    printFailure(error);
  }
  for (const { number, title } of stacked) console.log(`Built on this one: #${number} ${title}`);
  printConflicts([], shell);
}

const isNumber = (text: string) => /^[1-9]\d*$/.test(text);

// pause は、checks を見直す間。終わりの番号を返す
export async function main(
  args: string[],
  shell: Shell,
  pause: () => Promise<void>,
  makeTemp?: () => string,
): Promise<number> {
  const read = readArgs(
    {
      closes: { type: "string", multiple: true, default: [] },
      author: { type: "string", multiple: true, default: [] },
      "skip-main-ci": { type: "boolean", default: false },
    },
    ({ values, positionals: [number, commit, ...rest] }) =>
      rest.length === 0 &&
      isNumber(number ?? "") &&
      /^[0-9a-f]{40}$/.test(commit ?? "") &&
      values.closes.every(isNumber),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { values, positionals } = read;
  const [number, approved] = positionals as [string, string];
  try {
    const allowed = { issues: values.closes, authors: values.author };
    const pr = checkPullRequest(shell, number, approved, allowed);
    // PR のコミットは、手元にまだないことがある
    fetchOrigin(shell, [`pull/${number}/head`]);
    const head = await passWithMain(shell, pr, !values["skip-main-ci"], pause, makeTemp);
    const stacked = readStacked(shell, pr);
    // CI を1度も待たなかったときも、ここまでに止められていたら、マージする前に終わる
    await setImmediate();
    const how = ["-X", "PUT", "-f", "merge_method=merge", "-f", `sha=${head}`];
    sendToGitHub(shell, `pulls/${number}/merge`, how);
    console.log(`Merged #${number} ${pr.title} at ${head}`);
    finish(shell, stacked);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 止められても(Ctrl-C)、動いているコマンドが止まり、worktree を消した後に終わる。受け取るのは、main が待っている間だけのため
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => process.exit(process.exitCode ?? 1));
  }
  process.exitCode = await main(process.argv.slice(2), realShell, () =>
    setTimeout(CHECKS_PAUSE_MS),
  );
}
