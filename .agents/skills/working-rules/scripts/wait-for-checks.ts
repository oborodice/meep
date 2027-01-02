// CI の結果(コミットの checks)を待ち、通ったかと、落ちた job のログの終わりを返す。待たずに、今の結果だけを読むこともできる
import { existsSync, readdirSync } from "node:fs";
import { defaultBranch } from "./default-branch.ts";
import { printFailure } from "./failure.ts";
import { readList, withTimeLimit } from "./github-list.ts";
import { inProject } from "./project.ts";
import { SETTINGS_FILE } from "./read-settings.ts";
import { readSettings } from "./settings.ts";
import type { Shell } from "./shell.ts";

// 落ちた job のログは、終わりのこの行数だけを出す(落ちた理由は終わりに出る)
const SHOWN_LINES = 60;
// checks を見直す間
export const CHECKS_PAUSE_MS = 10_000;
// 既定のブランチに入る PR で必須の checks の名前の、書いてある所。GitHub の設定で増やしたら、そこにも足す(そこにないものは待たずに、
// 通ったとする)。空の並びなら、何も待たない
const REQUIRED = `requiredChecks in ${SETTINGS_FILE}`;
const WORKFLOWS = ".github/workflows";
// push の直後は、CI がまだ checks を出していない。続けてこれだけ見直しても出なければ、CI が動いていない
export const CHECKS_START_TRIES = 30;
// 必須のものの名前がわからないときは、どれも終わった後に、続けてこれだけ見直しても増えなければ、出そろったとする。後から出るもの(ほかの job を待つ job、
// 始まるのが遅い CI)がある。どれだけ待てば足りるかは決まらないので、そのようなプロジェクトは、名前を書く
export const SETTLED_TRIES = 3;
// checks は、既定のブランチに入るときに GitHub が必須の checks を見るのと同じところ(check runs)から読む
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

// プロジェクトの CI。必須の checks の名前か、名前がわからなければ、ワークフローがあるか("all": 出た checks の全部を待つ)、
// ないか("none": ほかの所で動く CI の checks が出なければ、何も待たない)
export type Ci = string[] | "all" | "none";

// 動かしたプロジェクトの CI を、そのファイルから読む
export function readCi(): Ci {
  const { requiredChecks } = readSettings();
  if (requiredChecks) return requiredChecks;
  const workflows = inProject(WORKFLOWS);
  const isWorkflow = (name: string) => /\.ya?ml$/.test(name);
  return existsSync(workflows) && readdirSync(workflows).some(isWorkflow) ? "all" : "none";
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
  // 待つものがなく、何も確かめていない。report が、わけを言う
  isUnchecked?: true;
  // どの check も1行ずつと、通らずに終わった check ごとの、リンクとログの終わり
  report: string[];
}

// commit の checks。同じ commit で CI が2度動くと(PR を開き直した等)、前の回の取り消されたものも並ぶため、名前ごとに新しい方だけ
function readChecks(shell: Shell, commit: string): Check[] {
  const path = `commits/${commit}/check-runs?per_page=100`;
  const runs = readList<Check>(shell, path, CHECK_RUNS).toSorted((a, b) => a.id - b.id);
  return [...new Map(runs.map((run) => [run.name, run])).values()];
}

// CI の checks が、読めたのに1つも出ないまま、待つのをやめた。読めなかったときと、一部だけが出たときは、ただの Error
export class CiNotStarted extends Error {}

const namesIn = (ci: Ci): string[] => (Array.isArray(ci) ? ci : []);

const hasStarted = (ci: Ci, checks: Check[]) =>
  checks.length > 0 && namesIn(ci).every((name) => checks.some((check) => check.name === name));

// CI のものが、1つも出ていないか。一部だけが出ている間は、これも hasStarted も false
const hasNone = (ci: Ci, checks: Check[]) =>
  !checks.some(({ name }) => !Array.isArray(ci) || ci.includes(name));

// 待つ checks のうち、通らずに終わったもの。まだ終わっていなければ undefined。
// 待つのは必須の checks だけ。GitHub の設定で必須の checks があるのは既定のブランチに入る PR だけなので、ほかの base では全部を待つ
// (必須のものがわからないときも)。
// CI より先に出て終わる checks(担当者を付けるもの)だけで終わったとしないよう、CI のものが出そろってから決める
function failedChecks(shell: Shell, ci: Ci, checks: Check[], base: string): Check[] | undefined {
  const awaitsAll = !Array.isArray(ci) || base !== defaultBranch(shell);
  const awaited = checks.filter(({ name }) => awaitsAll || ci.includes(name));
  if (!hasStarted(ci, checks) || awaited.some(({ status }) => status !== "completed"))
    return undefined;
  return awaited.filter(({ conclusion }) => !conclusion || !PASSING.includes(conclusion));
}

// 待たずに、今の結果だけを読む。all は、待たないものも入れた全部。まだ終わっていないか、待つものがなければ undefined
export function readFinishedChecks(
  shell: Shell,
  ci: Ci,
  base: string,
  commit: string,
): { all: Check[]; failed: Check[] } | undefined {
  if (ci.length === 0) return undefined;
  const all = readChecks(shell, commit);
  const failed = failedChecks(shell, ci, all, base);
  return failed && { all, failed };
}

// 待つ間に1度読めなくても(通信や GitHub の不調)、待つのをやめない
function readIfPossible<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    printFailure(error);
    return undefined;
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

const NO_CI =
  `no check ran: the project has no workflow in ${WORKFLOWS}/. ` +
  `If its CI runs elsewhere, name its checks as ${REQUIRED}`;

// 結果を決める checks が終わるのを待ち、待たなかったものも入れて全部を出す。待つもののないプロジェクトでは、通ったとする。
// startTries は、CI の checks が1つも出ないとき、始まっていないとするまでの回数。SETTLED_TRIES 以下なら、CI のないプロジェクトでもそうする
export async function waitForChecks(
  shell: Shell,
  ci: Ci,
  base: string,
  commit: string,
  pause: () => Promise<void>,
  startTries = CHECKS_START_TRIES,
): Promise<Checks> {
  if (ci.length === 0)
    return {
      passed: true,
      isUnchecked: true,
      report: [`no check is awaited, as ${REQUIRED} says`],
    };
  const limited = withTimeLimit(shell);
  // CI のものがそろって見えなかった、続けての回数(まだ出ていないときと、読めなかったとき)
  let missing = 0;
  // 前の回に、動いているものがなかったときの数と、そこから続けて同じだった回数
  let before = -1;
  let same = 0;
  while (true) {
    const seen = readIfPossible(() => {
      const checks = readChecks(limited, commit);
      // 既定のブランチの名前も、origin に聞く
      return { checks, failed: failedChecks(limited, ci, checks, base) };
    });
    const { checks, failed } = seen ?? { checks: [], failed: undefined };
    // 動いている間の回は数えない: 後から出る job は、前の job が終わってから出る
    const isQuiet = seen?.checks.length === 0 || failed !== undefined;
    same = isQuiet && checks.length === before ? same + 1 : 0;
    before = isQuiet ? checks.length : -1;
    const isSettled = Array.isArray(ci) || same >= SETTLED_TRIES;
    if (seen?.checks.length === 0 && ci === "none" && isSettled) {
      return { passed: true, isUnchecked: true, report: [NO_CI] };
    }
    if (failed && isSettled) {
      const lines = checks.map(
        ({ name, status, conclusion, url }) => `${conclusion ?? status}\t${name}\t${url}`,
      );
      return {
        passed: failed.length === 0,
        report: [...lines, ...failed.map((check) => failedLog(limited, check))],
      };
    }
    missing = hasStarted(ci, checks) ? 0 : missing + 1;
    // 前の回までが読めなかったのでも、その間に時間はたっているので、今の回に読めて何もなければ、始まっていないとする
    const isSeenEmpty = seen !== undefined && hasNone(ci, checks);
    if (missing >= (isSeenEmpty ? startTries : CHECKS_START_TRIES)) {
      const names = Array.isArray(ci) ? `the checks ${ci.join(" and ")}` : "any checks";
      // 名前のあるプロジェクトには勧めない: そこでは、CI が動かなかったか、名前が違う
      const hint =
        seen && ci === "all"
          ? `. If no CI ever runs on such commits, set ${REQUIRED} to []: no check is awaited then`
          : "";
      throw new (isSeenEmpty ? CiNotStarted : Error)(
        `${names} on ${commit} weren't seen in ${missing} tries in a row: ` +
          `CI didn't start, or they couldn't be read (the reasons are above)${hint}`,
      );
    }
    await pause();
  }
}
