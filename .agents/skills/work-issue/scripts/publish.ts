// PR の本文の節がどれも書かれていて、今のブランチを公開のリポジトリに出してよいこと(may-be-public.ts)を、初めに確かめる。
// そうなら、ブランチを、PR の入る先(base)の最新の上に載せ直して確かめてから push し、
// PR がなければ作り、あれば本文(題を渡したら題も)を書き換える。その後、CI の結果を待って出す。
// 待った checks が通ったら、setup-worktree.ts が worktree に付けた印を外す(通らなければ、直す間は付けたまま)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { baseBranch, currentBranch, MAIN, pullRequestField } from "./base.ts";
import { checkMayBePublic } from "./may-be-public.ts";
import { passesChecks, rebaseOntoBase } from "./rebase.ts";

const USAGE = `usage: node .claude/skills/work-issue/scripts/publish.ts [--make-public] <body-file> [<title>]
--make-public pushes a branch that isn't known to be one that may be public. For the fix of a
security flaw that is or may be severe, only once the maintainer has said to publish it.`;
// PR の本文の形。動かした場所ではなく、このスクリプトのあるリポジトリのものを読む
export const TEMPLATE = join(import.meta.dirname, "../../../../.github/pull_request_template.md");
// 本文の終わりに道具が付ける署名(Claude Code のもの)。最後の節の中身に数えない。
// 言葉の違うほかの道具の署名は、最後の節が空でも、中身に見える
const ATTRIBUTION = /^🤖 Generated with.*/ms;
// 落ちた job のログは、終わりのこの行数だけを出す(落ちた理由は終わりに出る)
const SHOWN_LINES = 60;
// push の直後は CI がまだ checks を出しておらず、--watch は「checks がない」ですぐ終わる。出るまで、この間を置いて見直す
const CHECKS_START_MS = 10_000;
// main に入る PR で必須の checks(ci.yml の job)
const REQUIRED = ["static", "test"];
// これだけ見直しても出なければ、CI が動いていない
export const CHECKS_START_TRIES = 30;
// 通らずに終わった checks のリンク。job が制限時間(timeout-minutes)で止められたときも、取り消し(cancel)になる
const FAILED_LINKS = '.[] | select(.bucket == "fail" or .bucket == "cancel") | .link';

// 見出し(## )ごとの、次の見出しまでの中身
function sections(markdown: string): Map<string, string> {
  const [, ...parts] = markdown.split(/^## /m);
  return new Map(
    parts.map((part) => {
      const [heading = "", ...content] = part.split("\n");
      return [heading.trim(), content.join("\n").trim()];
    }),
  );
}

// 形にある節が、本文にないか、空か、形の説明が残っていれば(書いたものと置き換える)、止める。
// 何もないことと、書き忘れたことを、読む人が見分けられるように
export function checkSections(body: string, template: string): void {
  const written = sections(body.replace(ATTRIBUTION, ""));
  const missing = [...sections(template)]
    .filter(([heading, comment]) => {
      const text = written.get(heading) ?? "";
      return text === "" || text.includes(comment);
    })
    .map(([heading]) => `"## ${heading}"`);
  if (missing.length > 0) {
    throw new Error(
      `the body isn't filled in under ${missing.join(", ")}; ` +
        "replace the template's comment, and when there is nothing to say, say so there",
    );
  }
}

// 作業の間に base が進んでいれば、ぶつかったまま PR を開かないよう、その上に載せ直す。確かめが全部通れば true
export function catchUpWithBase(shell: Shell, base: string): boolean {
  rebaseOntoBase(shell, base, ["rebase", "-q"]);
  return passesChecks(shell);
}

interface PullRequest {
  number: string;
  url: string;
}

export function openPullRequest(
  shell: Shell,
  base: string,
  body: string,
  title?: string,
): PullRequest {
  const branch = currentBranch(shell);
  const open = pullRequestField(shell, branch, "open", "number");
  // push の出力(GitHub の案内の remote: の行)は受け取って捨てる。失敗したときは、投げるエラーに載る
  if (!open) {
    if (!title) throw new Error("a new pull request needs a title");
    // -u は付けない: PR を作れずにやり直すとき、base を upstream から知る(base.ts)
    shell.read("git", ["push", "-q", "origin", branch]);
    const url = shell.read("gh", [
      "pr",
      "create",
      "--base",
      base,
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

interface Checks {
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

// 待つのは必須の checks だけ。出すのは全部。
// GitHub の設定で必須の checks があるのは main に入る PR だけなので、ほかの base では全部を待つ。
// CI より先に出て終わる checks(担当者を付けるもの)だけで通ったとしないよう、CI のものが出そろってから待つ
export async function waitForChecks(
  shell: Shell,
  base: string,
  pr: string,
  pause: () => Promise<void>,
): Promise<Checks> {
  const awaited = ["pr", "checks", pr, ...(base === MAIN ? ["--required"] : [])];
  const reported = () => {
    const names = shell.attempt("gh", [...awaited, "--json", "name", "--jq", ".[].name"]);
    return names.succeeded && REQUIRED.every((name) => names.output.split("\n").includes(name));
  };
  for (let tries = 1; !reported(); tries++) {
    if (tries === CHECKS_START_TRIES) {
      throw new Error(`the checks ${REQUIRED.join(" and ")} didn't start on #${pr}`);
    }
    await pause();
  }
  const watched = shell.succeeds("gh", [...awaited, "--watch"]);
  // 落ちた checks があると失敗で終わるが、出すことはできている
  shell.run("gh", ["pr", "checks", pr]);
  // --watch は、取り消された checks があっても成功で終わるため、通ったかはこれも見て決める
  const failedLinks = shell
    .read("gh", [...awaited, "--json", "bucket,link", "--jq", FAILED_LINKS])
    .split("\n")
    .filter(Boolean);
  const passed = watched && failedLinks.length === 0;
  return { passed, failedLogs: failedLinks.map((link) => failedLog(shell, link)) };
}

// 印のない worktree(手で作ったもの)では外せないが、外すものがないだけ
function unlockWorktree(shell: Shell): void {
  const path = shell.read("git", ["rev-parse", "--show-toplevel"]);
  shell.succeeds("git", ["worktree", "unlock", path]);
}

// pause は、checks が出るのを待つ間。終わりの番号を返す
export async function main(
  args: string[],
  shell: Shell,
  readFile: (path: string) => string,
  pause: () => Promise<void>,
): Promise<number> {
  const read = readArgs(
    { "make-public": { type: "boolean" } },
    (parsed) => [1, 2].includes(parsed.positionals.length),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { values, positionals } = read;
  const [body, title] = positionals as [string, string?];
  try {
    checkSections(readFile(body), readFile(TEMPLATE));
    if (!values["make-public"]) checkMayBePublic(shell);
    const base = baseBranch(shell);
    if (!catchUpWithBase(shell, base)) return 1;
    const { number, url } = openPullRequest(shell, base, body, title);
    console.log(url);
    const { passed, failedLogs } = await waitForChecks(shell, base, number, pause);
    for (const log of failedLogs) console.log(log);
    if (!passed) return 1;
    unlockWorktree(shell);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await main(
    process.argv.slice(2),
    realShell,
    (path) => readFileSync(path, "utf8"),
    () => setTimeout(CHECKS_START_MS),
  );
}
