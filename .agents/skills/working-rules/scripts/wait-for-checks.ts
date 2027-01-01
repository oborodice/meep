// CI の結果(コミットの checks)を待ち、通ったかと、落ちた job のログの終わりを返す。待たずに、今の結果だけを読むこともできる
import { printFailure } from "./failure.ts";
import { readList } from "./github-list.ts";
import type { Shell } from "./shell.ts";

// 落ちた job のログは、終わりのこの行数だけを出す(落ちた理由は終わりに出る)
const SHOWN_LINES = 60;
// checks を見直す間
export const CHECKS_PAUSE_MS = 10_000;
// main に入る PR で必須の checks(ci.yml の job)。GitHub の設定で増やしたら、ここにも足す(ここにないものは待たずに、通ったとする)
export const REQUIRED = ["static", "test"];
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

const hasStarted = (checks: Check[]) =>
  REQUIRED.every((name) => checks.some((check) => check.name === name));

// 待つ checks のうち、通らずに終わったもの。まだ終わっていなければ undefined。
// 待つのは必須の checks だけ。GitHub の設定で必須の checks があるのは main に入る PR だけなので、ほかの base では全部を待つ。
// CI より先に出て終わる checks(担当者を付けるもの)だけで終わったとしないよう、CI のものが出そろってから決める
function failedChecks(checks: Check[], base: string): Check[] | undefined {
  const awaited = checks.filter(({ name }) => base !== "main" || REQUIRED.includes(name));
  if (!hasStarted(checks) || awaited.some(({ status }) => status !== "completed")) return undefined;
  return awaited.filter(({ conclusion }) => !conclusion || !PASSING.includes(conclusion));
}

// 待たずに、今の結果だけを読む
export function readFailedChecks(shell: Shell, base: string, commit: string): Check[] | undefined {
  return failedChecks(readChecks(shell, commit), base);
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

// 結果を決める checks が終わるのを待ち、待たなかったものも入れて全部を出す
export async function waitForChecks(
  shell: Shell,
  base: string,
  commit: string,
  pause: () => Promise<void>,
): Promise<Checks> {
  // CI のものがそろって見えなかった、続けての回数(まだ出ていないときと、読めなかったとき)
  let missing = 0;
  while (true) {
    const checks = readChecksIfPossible(shell, commit);
    const failed = failedChecks(checks, base);
    if (failed) {
      const lines = checks.map(
        ({ name, status, conclusion, url }) => `${conclusion ?? status}\t${name}\t${url}`,
      );
      return {
        passed: failed.length === 0,
        report: [...lines, ...failed.map((check) => failedLog(shell, check))],
      };
    }
    missing = hasStarted(checks) ? 0 : missing + 1;
    if (missing === CHECKS_START_TRIES) {
      throw new Error(
        `the checks ${REQUIRED.join(" and ")} on ${commit} weren't seen in ${missing} tries in a row: ` +
          "CI didn't start, or they couldn't be read (the reasons are above)",
      );
    }
    await pause();
  }
}
