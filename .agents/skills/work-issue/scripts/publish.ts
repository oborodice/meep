// 今のブランチを最新の origin/main の上に載せ直して確かめてから push し、
// PR がなければ作り、あれば本文(題を渡したら題も)を書き換える。その後、CI の結果を待って出す。
// 必須の checks が通ったら、setup-worktree.ts が worktree に付けた印を外す(通らなければ、直す間は付けたまま)
import { setTimeout } from "node:timers/promises";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { passesChecks, rebaseOntoMain } from "./rebase.ts";

const USAGE = "usage: node .claude/skills/work-issue/scripts/publish.ts <body-file> [<title>]";
// 落ちた job のログは、終わりのこの行数だけを出す(落ちた理由は終わりに出る)
const SHOWN_LINES = 60;
// push の直後は CI がまだ checks を出しておらず、--watch は「checks がない」ですぐ終わる。出るまで、この間を置いて見直す
const CHECKS_START_MS = 10_000;
// これだけ見直しても出なければ、CI が動いていない
export const CHECKS_START_TRIES = 30;
// 通らずに終わった checks のリンク。job が制限時間(timeout-minutes)で止められたときも、取り消し(cancel)になる
const FAILED_LINKS = '.[] | select(.bucket == "fail" or .bucket == "cancel") | .link';

// 作業の間に main が進んでいれば、ぶつかったまま PR を開かないよう、その上に載せ直す。確かめが全部通れば true
export function catchUpWithMain(shell: Shell): boolean {
  shell.read("git", ["fetch", "-q", "origin", "main"]);
  rebaseOntoMain(shell, ["rebase", "-q", "origin/main"]);
  return passesChecks(shell);
}

export interface PullRequest {
  number: string;
  url: string;
}

export function openPullRequest(shell: Shell, body: string, title?: string): PullRequest {
  const branch = shell.read("git", ["branch", "--show-current"]);
  const open = shell.read("gh", [
    "pr",
    "list",
    "--head",
    branch,
    "--state",
    "open",
    "--json",
    "number",
    "--jq",
    ".[0].number // empty",
  ]);
  // push の出力(GitHub の案内の remote: の行)は受け取って捨てる。失敗したときは、投げるエラーに載る
  if (!open) {
    if (!title) throw new Error("a new pull request needs a title");
    shell.read("git", ["push", "-q", "-u", "origin", branch]);
    const url = shell.read("gh", [
      "pr",
      "create",
      "--base",
      "main",
      "--head",
      branch,
      "--title",
      title,
      "--body-file",
      body,
    ]);
    return { number: url.slice(url.lastIndexOf("/") + 1), url };
  }
  shell.read("git", ["push", "-q", "--force-with-lease", "origin", branch]);
  shell.read("gh", ["pr", "edit", open, "--body-file", body, ...(title ? ["--title", title] : [])]);
  return {
    number: open,
    url: shell.read("gh", ["pr", "view", open, "--json", "url", "--jq", ".url"]),
  };
}

export interface Checks {
  passed: boolean;
  // 通らずに終わった check ごとに、リンクとログの終わり
  failedLogs: string[];
}

function failedLog(shell: Shell, link: string): string {
  const job = link.slice(link.lastIndexOf("/") + 1);
  // ログを取れなければ(始まる前に取り消された job にはない)、出力はその理由になる
  const view = (option: string) =>
    shell.attempt("gh", ["run", "view", "--job", job, option]).output.trimEnd();
  // 取り消された job には落ちたステップがなく、--log-failed は何も出さない
  const log = view("--log-failed") || view("--log");
  return [`=== not passed: ${link}`, ...log.split("\n").slice(-SHOWN_LINES)].join("\n");
}

// 待つのは必須の checks だけ。出すのは全部
export async function waitForChecks(
  shell: Shell,
  pr: string,
  pause: () => Promise<void>,
): Promise<Checks> {
  const reported = () => shell.succeeds("gh", ["pr", "checks", pr, "--required", "--json", "name"]);
  for (let tries = 1; !reported(); tries++) {
    if (tries === CHECKS_START_TRIES) throw new Error(`no required checks reported on #${pr}`);
    await pause();
  }
  const watched = shell.succeeds("gh", ["pr", "checks", pr, "--watch", "--required"]);
  // 落ちた checks があると失敗で終わるが、出すことはできている
  shell.run("gh", ["pr", "checks", pr]);
  // --watch は、取り消された checks があっても成功で終わるため、通ったかはこれも見て決める
  const failedLinks = shell
    .read("gh", ["pr", "checks", pr, "--required", "--json", "bucket,link", "--jq", FAILED_LINKS])
    .split("\n")
    .filter(Boolean);
  const passed = watched && failedLinks.length === 0;
  if (passed) {
    // 印のない worktree(手で作ったもの)では外せないが、外すものがないだけ
    shell.succeeds("git", [
      "worktree",
      "unlock",
      shell.read("git", ["rev-parse", "--show-toplevel"]),
    ]);
  }
  return { passed, failedLogs: failedLinks.map((link) => failedLog(shell, link)) };
}

// pause は、checks が出るのを待つ間。終わりの番号を返す
export async function main(
  args: string[],
  shell: Shell,
  pause: () => Promise<void>,
): Promise<number> {
  const read = readArgs({}, (parsed) => [1, 2].includes(parsed.positionals.length), args);
  if ("help" in read) return showUsage(USAGE, read);
  const { positionals } = read;
  const [body, title] = positionals as [string, string?];
  try {
    if (!catchUpWithMain(shell)) return 1;
    const { number, url } = openPullRequest(shell, body, title);
    console.log(url);
    const { passed, failedLogs } = await waitForChecks(shell, number, pause);
    for (const log of failedLogs) console.log(log);
    return passed ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2), realShell, () =>
    setTimeout(CHECKS_START_MS),
  );
}
