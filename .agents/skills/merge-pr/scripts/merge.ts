// 承認された PR を、既定のブランチ(base)へマージする。承認されたコミットは引数で受け取り、承認そのものは探さない。
// 確かめが1つでも外れたら、わけを言って止まる。base が進んでいたら、載せ直して CI を待つ
import { setImmediate, setTimeout } from "node:timers/promises";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { fetchOrigin } from "../../working-rules/scripts/fetch-origin.ts";
import { readList, withTimeLimit } from "../../working-rules/scripts/github-list.ts";
import { sendToGitHub } from "../../working-rules/scripts/github-send.ts";
import { main as printConflicts } from "./pr-conflicts.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  CHECKS_PAUSE_MS,
  type Ci,
  CiNotStarted,
  readCi,
  waitForChecks,
} from "../../working-rules/scripts/wait-for-checks.ts";
import { mainCheckout } from "../../working-rules/scripts/worktree.ts";
import { checkRebased, cleanRebase } from "./clean-rebase.ts";
import { closedIssues } from "./closed-issues.ts";

const USAGE = `usage: node <skills>/merge-pr/scripts/merge.ts [--closes <issue>]… [--skip-base-ci] <pr> <approved commit>
Merges an approved pull request into the default branch with a merge commit, or stops with the reason.
It never looks for an approval: that is the maintainer's word to you, and <approved commit> is the full
commit that it was given for. When the default branch has moved, it rebases the pull request, pushes it
and waits for CI. When it was stopped, run it again with the same arguments: it goes on from a head that
is exactly a clean rebase of the approved commit, and stops at any other.
The last line gives the result. The exit code is 0 only when what was approved is merged.
--closes names an issue that the merge closes, by its number. They have to be exactly those that the
title, the body and the commit messages close; without it, none. An issue linked by hand on GitHub's page
isn't seen.
The default branch's own CI has to pass too. Only when none began on its newest commit, as after an
automatic merge, the script says so and goes on to the pull request's CI on top of that commit.
--skip-base-ci doesn't ask for the default branch's own CI: for a pull request that repairs it. The pull
request's own CI still has to pass.`;

// ワークフローのトークン(GITHUB_TOKEN)で push やマージをした人として、GitHub が出す名前
const WORKFLOW_ACTOR = "github-actions[bot]";
// そのトークンで入ったコミットでは、CI が始まっていないとするまでに、checks をこれだけ読む(間を入れて20秒)。push でワークフローは
// 始まらない(https://docs.github.com/en/actions/concepts/security/github_token)が、GitHub Actions でない CI は動くことがある。
// その始まりは測れないので、GitHub Actions の CI が push から始まるまで(最新の100回で、2〜4秒。2027-01-02)から決めた
const WORKFLOW_PUSH_TRIES = 3;

const PULL_REQUEST =
  "{number, title, body, state, merged, draft, base: .base.ref, defaultBranch: .base.repo.default_branch, " +
  "branch: .head.ref, isFromHere: (.head.repo.id == .base.repo.id), head: .head.sha, " +
  "mergeCommit: .merge_commit_sha}";

interface PullRequest {
  number: number;
  title: string;
  // 空なら null
  body: string | null;
  state: "open" | "closed";
  merged: boolean;
  draft: boolean;
  base: string;
  defaultBranch: string;
  branch: string;
  // フォークからでない
  isFromHere: boolean;
  head: string;
  // マージされた後は、base に入ったコミット。その前は、GitHub が試しに作ったもの
  mergeCommit: string;
}

// マージされたか、されたのが承認されたものかが、まだわからない。動かし直すと確かめる
class Unconfirmed extends Error {}

function readPullRequest(shell: Shell, number: number): PullRequest {
  const path = `repos/{owner}/{repo}/pulls/${number}`;
  try {
    return JSON.parse(shell.read("gh", ["api", path, "--jq", PULL_REQUEST]));
  } catch (error) {
    throw new Unconfirmed(failureText(error));
  }
}

function checkState({ merged, state, draft, base, defaultBranch }: PullRequest): void {
  if (base !== defaultBranch) {
    throw new Error(`the pull request goes into ${base}, not ${defaultBranch}`);
  }
  if (!merged && state === "closed") throw new Error("the pull request is closed");
  if (draft) throw new Error("the pull request is a draft");
}

function checkClosedIssues(shell: Shell, pr: PullRequest, expected: number[]): void {
  const messages = shell.read("git", ["log", "--format=%B", `origin/${pr.base}..${pr.head}`]);
  // 題は、マージのコミットの文になる
  const closed = closedIssues([pr.title, pr.body ?? "", messages]);
  const list = (issues: number[]) => issues.map((issue) => `#${issue}`).join(", ") || "none";
  console.log(`Issues that the merge closes: ${list(closed)}`);
  if (closed.join() !== [...new Set(expected)].toSorted((a, b) => a - b).join()) {
    throw new Error(
      `the merge closes ${list(closed)}, but --closes names ${list(expected)}: ` +
        "name each of these issues that is finished, and only these, and reword what would close another",
    );
  }
}

// name は、commit のあるブランチ
async function requireCi(
  shell: Shell,
  ci: Ci,
  { base }: PullRequest,
  { name, commit, startTries }: { name: string; commit: string; startTries?: number },
  pause: () => Promise<void>,
): Promise<void> {
  console.log(`Waiting for CI on ${name} (${commit})`);
  const { passed, isUnchecked, report } = await waitForChecks(
    shell,
    ci,
    base,
    commit,
    pause,
    startTries,
  );
  if (isUnchecked) console.log(report.join("\n"));
  if (!passed) throw new Error([`CI didn't pass on ${name} (${commit})`, ...report].join("\n"));
}

function fetchBase(shell: Shell, base: string): string {
  fetchOrigin(shell, [`refs/heads/${base}`]);
  return shell.read("git", ["rev-parse", `origin/${base}`]);
}

// base の先頭の commit を、ワークフローがそのトークンで入れたか(自動のマージ等)。読めないか、まだ GitHub に出ていなければ、false
function isPushedByWorkflow(shell: Shell, base: string, commit: string): boolean {
  // 同じコミットが2度入っていれば、新しい方
  const filter = `first(.[] | select(.after == "${commit}") | .actor.login)`;
  const path = "repos/{owner}/{repo}/activity";
  const query = ["-X", "GET", "-f", `ref=refs/heads/${base}`, "--jq", filter];
  try {
    return withTimeLimit(shell).read("gh", ["api", path, ...query]) === WORKFLOW_ACTOR;
  } catch (error) {
    printFailure(error);
    return false;
  }
}

// head を今の base の上に載せ直して push する。誰かが先に push していたら、push は断られる
function moveOntoBase(shell: Shell, pr: PullRequest, head: string, makeTemp?: () => string) {
  const { branch, base, isFromHere } = pr;
  if (!isFromHere) {
    throw new Error(`${base} has moved, and only the owner of the fork can rebase ${branch}`);
  }
  const moved = cleanRebase(shell, head, `origin/${base}`, makeTemp);
  const ref = `refs/heads/${branch}`;
  const push = ["push", "-q", `--force-with-lease=${ref}:${head}`, "origin", `${moved}:${ref}`];
  shell.read("git", push);
  console.log(`Rebased onto ${base} with the same content, and pushed as ${moved}`);
  return moved;
}

// 今の base と一緒に CI を通ったコミットを返す。CI を待つ間に base が進めば(ほかのマージ)、やり直す
async function passWithBase(
  shell: Shell,
  ci: Ci,
  pr: PullRequest,
  asksBaseCi: boolean,
  pause: () => Promise<void>,
  makeTemp?: () => string,
): Promise<string> {
  let head = pr.head;
  let latest = fetchBase(shell, pr.base);
  while (true) {
    const baseCommit = latest;
    try {
      if (asksBaseCi) {
        const startTries = isPushedByWorkflow(shell, pr.base, baseCommit)
          ? WORKFLOW_PUSH_TRIES
          : undefined;
        await requireCi(shell, ci, pr, { name: pr.base, commit: baseCommit, startTries }, pause);
      }
    } catch (error) {
      // base が進むと、古いコミットの CI は取り消されることがある
      latest = fetchBase(shell, pr.base);
      if (latest !== baseCommit) continue;
      if (!(error instanceof CiNotStarted)) throw error;
      // この後に確かめる、この上に載った PR の CI が、2つが一緒に動くかを示す
      console.log(
        `No CI began on ${pr.base} (${baseCommit}): the pull request's own CI on top of it decides`,
      );
    }
    if (!shell.succeeds("git", ["merge-base", "--is-ancestor", baseCommit, head])) {
      // もうマージされたブランチに push しない
      if (readPullRequest(shell, pr.number).merged) {
        throw new Unconfirmed("someone else merged it in the meantime");
      }
      head = moveOntoBase(shell, pr, head, makeTemp);
    }
    await requireCi(shell, ci, pr, { name: pr.branch, commit: head }, pause);
    latest = fetchBase(shell, pr.base);
    if (latest === baseCommit) return head;
  }
}

// head のときだけマージし、されたことを GitHub で確かめて、base に入ったコミットを返す
function mergeAt(shell: Shell, number: number, head: string): string {
  let refusal: unknown = new Unconfirmed("GitHub took the merge, but doesn't show it yet");
  try {
    const how = ["-X", "PUT", "-f", "merge_method=merge", "-f", `sha=${head}`];
    sendToGitHub(shell, `pulls/${number}/merge`, how);
  } catch (error) {
    // GitHub が断ったのでなければ、答えが届かなかっただけで、マージはされていることがある
    const text = failureText(error);
    refusal = /\bHTTP 4\d\d\b/.test(text) ? error : new Unconfirmed(text);
  }
  const after = readPullRequest(shell, number);
  if (!after.merged) throw refusal;
  // ほかの誰かが、別のものを push してマージしていた。動かし直すと、承認されたものかを確かめる
  if (after.head !== head) throw new Unconfirmed(`it was merged at ${after.head}, not at ${head}`);
  return after.mergeCommit;
}

// このブランチに入る、開いた PR を挙げる。マージでブランチが消えると、GitHub が入る先を変えるため、マージの前に動かす
function printStacked(shell: Shell, { branch, isFromHere }: PullRequest): void {
  if (!isFromHere) return;
  // 挙げられなくても、マージはできる
  try {
    const filter = `.[] | select(.base.ref == ${JSON.stringify(branch)}) | {number, title}`;
    const list = "pulls?state=open&per_page=100";
    for (const { number, title } of readList<{ number: number; title: string }>(
      shell,
      list,
      filter,
    )) {
      console.log(`Stacked on this one: #${number} ${title}`);
    }
  } catch (error) {
    printFailure(error);
  }
}

// 手元の base を進める。作業中のものに触ることになるときは、git が断る
function updateLocal(shell: Shell, base: string): void {
  fetchBase(shell, base);
  const top = mainCheckout(shell);
  const isOnBase = shell.read("git", ["branch", "--show-current"], top) === base;
  const update = isOnBase
    ? ["merge", "-q", "--ff-only", `origin/${base}`]
    : ["fetch", "-q", "origin", `${base}:${base}`];
  const { succeeded, output } = shell.attempt("git", update, top);
  console.log(
    succeeded ? `The local ${base} is up to date` : `The local ${base} stays:\n${output.trim()}`,
  );
}

// マージの後にすることは、失敗しても、出して次へ進む
function finish(shell: Shell, base: string): void {
  try {
    updateLocal(shell, base);
  } catch (error) {
    printFailure(error);
  }
  printConflicts([], shell);
}

// わけの細かいところを先に、結果を最後の1行に出す
function printStopped(number: number, wasMerged: boolean, error: unknown): void {
  const [reason, ...details] = failureText(error).split("\n");
  if (details.length > 0) console.error(details.join("\n"));
  if (error instanceof Error && error.cause) printFailure(error.cause);
  const known = wasMerged ? "Merged, but not confirmed as what was approved" : "Not merged";
  const result = error instanceof Unconfirmed ? "Unknown, run this again" : known;
  console.log(`${result}: #${number}: ${reason}`);
}

const isNumber = (text: string) => /^[1-9]\d*$/.test(text);

// pause は、checks を見直す間。findCi は、プロジェクトの CI を読む。終わりの番号を返す
export async function main(
  args: string[],
  shell: Shell,
  pause: () => Promise<void>,
  findCi: () => Ci,
  makeTemp?: () => string,
): Promise<number> {
  const read = readArgs(
    {
      closes: { type: "string", multiple: true, default: [] },
      "skip-base-ci": { type: "boolean", default: false },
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
  const number = Number(positionals[0]);
  const approved = positionals[1] ?? "";
  const closes = values.closes.map(Number);
  let wasMerged = false;
  try {
    const pr = readPullRequest(shell, number);
    wasMerged = pr.merged;
    checkState(pr);
    // 承認されたコミットは、ここの origin にはないことがある(重大な欠陥の修正は、非公開のフォークで承認される)
    const isHere = shell.succeeds("git", ["cat-file", "-e", `${approved}^{commit}`]);
    fetchOrigin(shell, [`refs/heads/${pr.base}`, pr.head, ...(isHere ? [] : [approved])]);
    const mergedOnto = pr.merged ? `${pr.mergeCommit}^1` : `origin/${pr.base}`;
    checkRebased(shell, approved, pr.head, mergedOnto, makeTemp);
    let { mergeCommit } = pr;
    if (pr.merged) {
      printStacked(shell, pr);
    } else {
      checkClosedIssues(shell, pr, closes);
      const asksBaseCi = !values["skip-base-ci"];
      const head = await passWithBase(shell, findCi(), pr, asksBaseCi, pause, makeTemp);
      // CI を待つ間に、本文や入る先が変わっていることがある
      const now = readPullRequest(shell, number);
      checkState(now);
      checkClosedIssues(shell, { ...now, head }, closes);
      printStacked(shell, now);
      // ここまでに止められていたら(Ctrl-C)、マージする前に終わる
      await setImmediate();
      mergeCommit = mergeAt(shell, number, head);
    }
    finish(shell, pr.base);
    console.log(`Merged: #${number} as ${mergeCommit}`);
    return 0;
  } catch (error) {
    printStopped(number, wasMerged, error);
    return 1;
  }
}

if (import.meta.main) {
  // 止められても(Ctrl-C)、動いているコマンドが止まり、worktree を消した後に終わる。
  // 載せ直す間はほかの処理が割り込まないため、受け取るのは、CI を待つ間とマージの直前だけ
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      if (process.exitCode === undefined) console.log(`Not merged: stopped by ${signal}`);
      process.exit(process.exitCode ?? 1);
    });
  }
  const pause = () => setTimeout(CHECKS_PAUSE_MS);
  process.exitCode = await main(process.argv.slice(2), realShell, pause, readCi);
}
