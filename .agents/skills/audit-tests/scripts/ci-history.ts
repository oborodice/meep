// CI の最近の記録から、落ちたテスト(同じコミットで通りもしたものを先に)、job の時間、遅いテストを出す
import { stripVTControlCharacters } from "node:util";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { OWN_SETTINGS, readSettings } from "../../audit/scripts/stack-settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit-tests/scripts/ci-history.ts
Reads the last runs of CI with gh (of the workflow that ciWorkflow names in ${OWN_SETTINGS}, or of all), and prints the tests that failed, first those that failed and
passed at the same commit; how long the jobs took; and how many tests the last run on the default branch that
passed ran, with the slowest. Changes nothing on GitHub.`;
const RUNS = "repos/{owner}/{repo}/actions/runs";
// 1度に読める数の上限
const READ_RUNS = 100;
// job の時間を見る、通った回の数。1回に1度、GitHub に聞く
const TIMED_RUNS = 20;
const SHOWN_SLOW = 15;

interface Run {
  id: number;
  run_attempt: number;
  conclusion: string | null;
  head_branch: string;
  head_sha: string;
}

interface Job {
  id: number;
  name: string;
  conclusion: string | null;
  started_at: string;
  completed_at: string;
}

const readJson = <T>(shell: Shell, path: string): T =>
  JSON.parse(shell.read("gh", ["api", path])) as T;

const jobsOf = (shell: Shell, path: string): Job[] =>
  readJson<{ jobs: Job[] }>(shell, `${RUNS}/${path}/jobs`).jobs;

// job のログの行から、時刻と色を除いたもの。もう消えていて読めなければ undefined。
// やり直した回の前の回のログは、gh run view --job では、最後の回のものになるため(2.108.0)、API で読む
function logLines(shell: Shell, job: Job): string[] | undefined {
  const path = `repos/{owner}/{repo}/actions/jobs/${job.id}/logs`;
  // 新しい gh は、色の付いた答えを、この指定がなければ出さない。古い gh は、この指定を知らない
  let log = shell.attempt("gh", ["api", "--allow-escape-sequences", path]);
  if (!log.succeeded) log = shell.attempt("gh", ["api", path]);
  if (!log.succeeded) return undefined;
  return stripVTControlCharacters(log.output)
    .split("\n")
    .map((line) => line.replace(/^\S+Z /, ""));
}

// 落ちたテストの名前。テストの外で落ちた job なら、その名前
function failuresIn(shell: Shell, job: Job): string[] {
  const lines = logLines(shell, job);
  if (!lines) return [`the job ${job.name} (its log can't be read)`];
  const tests = lines
    .filter((line) => line.startsWith(" FAIL "))
    .map((line) => line.replace(" FAIL ", "").trim().replace(/\s+/g, " "));
  return tests.length > 0 ? tests : [`the job ${job.name}, outside the tests`];
}

interface Failure {
  // 同じコミットで、同じ job が通った回もある
  unsteady: boolean;
  // 回の番号と、そのブランチ
  runs: Set<string>;
}

function findFailures(shell: Shell, runs: Run[]): Map<string, Failure> {
  const failures = new Map<string, Failure>();
  for (const { id, run_attempt, head_branch } of runs) {
    const jobs = Array.from({ length: run_attempt }, (_, i) =>
      jobsOf(shell, `${id}/attempts/${i + 1}`),
    ).flat();
    for (const job of jobs.filter(({ conclusion }) => conclusion === "failure")) {
      const passed = jobs.some(
        ({ name, conclusion }) => name === job.name && conclusion === "success",
      );
      for (const name of failuresIn(shell, job)) {
        const failure = failures.get(name) ?? { unsteady: false, runs: new Set() };
        failure.unsteady ||= passed;
        failure.runs.add(`${id} ${head_branch}`);
        failures.set(name, failure);
      }
    }
  }
  return failures;
}

function printFailures(title: string, failures: [string, Failure][]): void {
  console.log(`${title}: ${failures.length}`);
  for (const [name, { runs }] of failures.toSorted(([, a], [, b]) => b.runs.size - a.runs.size))
    console.log(`  ${name} (in ${[...runs].join(", ")})`);
  console.log("");
}

const passedJobs = (shell: Shell, { id }: Run): Job[] =>
  jobsOf(shell, String(id)).filter(({ conclusion }) => conclusion === "success");

const secondsOf = ({ started_at, completed_at }: Job): number =>
  (Date.parse(completed_at) - Date.parse(started_at)) / 1000;

function printTimes(jobs: Job[]): void {
  console.log(`Seconds that each job took in the last ${TIMED_RUNS} runs that passed`);
  for (const name of new Set(jobs.map((job) => job.name))) {
    const times = jobs
      .filter((job) => job.name === name)
      .map(secondsOf)
      .sort((a, b) => a - b);
    const middle = times[Math.floor(times.length / 2)];
    console.log(`  ${name}: ${middle} in the middle, ${times.at(-1)} at most`);
  }
  console.log("");
}

// Vitest が時間を出す行: 「✓ 名前 458ms」(300ms を超えたテスト)と「✓ プロジェクト ファイル (5 tests) 1234ms」
function printSlowest(lines: string[]): void {
  const timed = lines.flatMap((line) => {
    const [, name, ms] = /^\s*✓\s+(.*?)\s+(\d+)ms$/.exec(line) ?? [];
    return name === undefined ? [] : [{ name: name.replace(/\s+/g, " "), ms: Number(ms) }];
  });
  const isFile = ({ name }: { name: string }) => /\(\d+ tests?\b[^)]*\)$/.test(name);
  const show = (title: string, entries: { name: string; ms: number }[]) => {
    console.log(title);
    for (const { name, ms } of entries.toSorted((a, b) => b.ms - a.ms).slice(0, SHOWN_SLOW))
      console.log(`  ${ms}ms ${name}`);
    console.log("");
  };
  show("Slowest files of that run", timed.filter(isFile));
  show(
    "Slowest tests of that run",
    timed.filter((entry) => !isFile(entry)),
  );
}

// Vitest が終わりに出す数
const TOTALS = /^\s*(?:Test Files|Tests)\s/;

// 結果を探す回の数。ほかのワークフローの回も、ログの消えた回も数える
const SEARCHED_RUNS = 10;

// 既定のブランチで通った回のうち、Vitest の結果のある最後のものと、そのログ
function lastResults(shell: Shell, passed: Run[]): { last: Run; lines: string[] } {
  const trunk = defaultBranch(shell);
  const onTrunk = passed.filter(({ head_branch }) => head_branch === trunk);
  for (const last of onTrunk.slice(0, SEARCHED_RUNS)) {
    for (const job of passedJobs(shell, last)) {
      const lines = logLines(shell, job);
      if (lines?.some((line) => TOTALS.test(line))) return { last, lines };
    }
  }
  throw new Error(
    `no log with the results of Vitest in the last ${SEARCHED_RUNS} runs on ${trunk} that passed, of the last ${READ_RUNS} runs`,
  );
}

// 既定のブランチで通った最後の回の、流れたテストの数と、遅いもの。テストの job は、ログに数のあるもの
function printLastRun(shell: Shell, passed: Run[]): void {
  const { last, lines } = lastResults(shell, passed);
  console.log(`The last run on ${last.head_branch} that passed, at ${last.head_sha}`);
  for (const line of lines.filter((text) => TOTALS.test(text)))
    console.log(`  ${line.trim().replace(/\s+/g, " ")}`);
  console.log("");
  printSlowest(lines);
}

export function main(args: string[], shell: Shell, settings = readSettings): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const { ciWorkflow } = settings();
    const from = ciWorkflow ? `workflows/${ciWorkflow}/runs` : "runs";
    const { workflow_runs: runs } = readJson<{ workflow_runs: Run[] }>(
      shell,
      `repos/{owner}/{repo}/actions/${from}?per_page=${READ_RUNS}`,
    );
    const failures = [
      ...findFailures(
        shell,
        runs.filter(({ conclusion, run_attempt }) => conclusion === "failure" || run_attempt > 1),
      ),
    ];
    printFailures(
      "Failed, and passed at the same commit",
      failures.filter(([, { unsteady }]) => unsteady),
    );
    printFailures(
      "Failed, and not tried again until it passed",
      failures.filter(([, { unsteady }]) => !unsteady),
    );

    const passed = runs.filter(({ conclusion }) => conclusion === "success");
    printTimes(passed.slice(0, TIMED_RUNS).flatMap((run) => passedJobs(shell, run)));
    printLastRun(shell, passed);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
