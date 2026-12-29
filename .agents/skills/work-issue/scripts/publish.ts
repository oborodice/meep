// PR の本文の節がどれも書かれていて、今のブランチを公開のリポジトリに出してよいこと(may-be-public.ts)を、初めに確かめる。
// そうなら、ブランチを、PR の入る先(base)の最新の上に載せ直して確かめてから push し、
// PR がなければ作り、あれば本文(題を渡したら題も)を書き換える。その後、CI の結果を待って出す。
// 待った checks が通ったら、setup-worktree.ts が worktree に付けた印を外す(通らなければ、直す間は付けたまま)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { readList } from "../../../../scripts/github-list.ts";
import { sendToGitHub } from "../../../../scripts/github-send.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { baseBranch, currentBranch, MAIN, pullRequestOf } from "./base.ts";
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
// checks を見直す間
const CHECKS_PAUSE_MS = 10_000;
// main に入る PR で必須の checks(ci.yml の job)。GitHub の設定で増やしたら、ここにも足す(ここにないものは待たずに、通ったとする)
const REQUIRED = ["static", "test"];
// push の直後は、CI がまだ checks を出していない。続けてこれだけ見直しても出なければ、CI が動いていない
export const CHECKS_START_TRIES = 30;
// checks は、main に入るときに GitHub が必須の checks を見るのと同じところ(check runs)から読む
const CHECK_RUNS = ".check_runs[] | {id, name, status, conclusion, url: .html_url}";
// check の終わり方
type Conclusion =
  | "success"
  | "neutral"
  | "skipped"
  | "failure"
  | "cancelled"
  | "timed_out"
  | "action_required"
  | "stale"
  | "startup_failure";
// 必須の checks が通ったと、GitHub が見なす終わり方。job が制限時間(timeout-minutes)で止められたときは、cancelled になる
const PASSING: Conclusion[] = ["success", "neutral", "skipped"];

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

// PR の場所を返す
export function openPullRequest(shell: Shell, base: string, body: string, title?: string): string {
  const branch = currentBranch(shell);
  const open = pullRequestOf(shell, branch, "open");
  // -F は @ の後のファイルの中身を送り、-f は値を文字のまま送る
  const fields = ["-F", `body=@${body}`, ...(title ? ["-f", `title=${title}`] : [])];
  // push の出力(GitHub の案内の remote: の行)は受け取って捨てる。失敗したときは、投げるエラーに載る
  if (!open) {
    if (!title) throw new Error("a new pull request needs a title");
    // -u は付けない: PR を作れずにやり直すとき、base を upstream から知る(base.ts)
    shell.read("git", ["push", "-q", "origin", branch]);
    return sendToGitHub(shell, "pulls", [...fields, "-f", `base=${base}`, "-f", `head=${branch}`]);
  }
  shell.read("git", ["push", "-q", "--force-with-lease", "origin", branch]);
  return sendToGitHub(shell, `pulls/${open.number}`, ["-X", "PATCH", ...fields]);
}

interface Check {
  // GitHub Actions のものでは、job の番号と同じ
  id: number;
  name: string;
  status: "queued" | "in_progress" | "completed" | "waiting" | "requested" | "pending";
  // 終わるまで null
  conclusion: Conclusion | null;
  url: string;
}

interface Checks {
  passed: boolean;
  // どの check も1行ずつと、通らずに終わった check ごとの、リンクとログの終わり
  report: string[];
}

// commit の checks。同じ commit で CI が2度動くと(PR を開き直した等)、前の回の取り消されたものも並ぶため、名前ごとに新しい方だけ
function readChecks(shell: Shell, commit: string): Check[] {
  const path = `commits/${commit}/check-runs?per_page=100`;
  const runs = readList<Check>(shell, path, CHECK_RUNS).toSorted((a, b) => a.id - b.id);
  return [...new Map(runs.map((run) => [run.name, run])).values()];
}

// 待つ間に1度読めなくても(通信や GitHub の不調)、待つのをやめない
function readChecksIfPossible(shell: Shell, commit: string): Check[] {
  try {
    return readChecks(shell, commit);
  } catch (error) {
    printFailure(error);
    return [];
  }
}

function failedLog(shell: Shell, { id, url }: Check): string {
  // ログを取れなければ(始まる前に取り消された job にはない)、出力はその理由になる
  const view = (option: string) =>
    shell.attempt("gh", ["run", "view", "--job", String(id), option]).output.trimEnd();
  // 取り消された job には落ちたステップがなく、--log-failed は何も出さない
  const log = view("--log-failed") || view("--log");
  return [`=== not passed: ${url}`, ...log.split("\n").slice(-SHOWN_LINES)].join("\n");
}

// 待つのは必須の checks だけ。出すのは全部。
// GitHub の設定で必須の checks があるのは main に入る PR だけなので、ほかの base では全部を待つ。
// CI より先に出て終わる checks(担当者を付けるもの)だけで通ったとしないよう、CI のものが出そろってから待つ
export async function waitForChecks(
  shell: Shell,
  base: string,
  commit: string,
  pause: () => Promise<void>,
): Promise<Checks> {
  const isAwaited = ({ name }: Check) => base !== MAIN || REQUIRED.includes(name);
  // CI のものがそろって見えなかった、続けての回数(まだ出ていないときと、読めなかったとき)
  let missing = 0;
  while (true) {
    const checks = readChecksIfPossible(shell, commit);
    const started = REQUIRED.every((name) => checks.some((check) => check.name === name));
    const awaited = checks.filter(isAwaited);
    if (started && awaited.every(({ status }) => status === "completed")) {
      const failed = awaited.filter(
        ({ conclusion }) => !conclusion || !PASSING.includes(conclusion),
      );
      const lines = checks.map(
        ({ name, status, conclusion, url }) => `${conclusion ?? status}\t${name}\t${url}`,
      );
      return {
        passed: failed.length === 0,
        report: [...lines, ...failed.map((check) => failedLog(shell, check))],
      };
    }
    missing = started ? 0 : missing + 1;
    if (missing === CHECKS_START_TRIES) {
      throw new Error(
        `the checks ${REQUIRED.join(" and ")} on ${commit} weren't seen in ${missing} tries in a row: ` +
          "CI didn't start, or they couldn't be read (the reasons are above)",
      );
    }
    await pause();
  }
}

// 印のない worktree(手で作ったもの)では外せないが、外すものがないだけ
function unlockWorktree(shell: Shell): void {
  const path = shell.read("git", ["rev-parse", "--show-toplevel"]);
  shell.succeeds("git", ["worktree", "unlock", path]);
}

// pause は、checks を見直す間。終わりの番号を返す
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
    console.log(openPullRequest(shell, base, body, title));
    const commit = shell.read("git", ["rev-parse", "HEAD"]);
    const { passed, report } = await waitForChecks(shell, base, commit, pause);
    for (const part of report) console.log(part);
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
    () => setTimeout(CHECKS_PAUSE_MS),
  );
}
