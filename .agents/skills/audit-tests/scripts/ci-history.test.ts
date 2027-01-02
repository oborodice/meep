import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./ci-history.ts";

const settings = () => ({ ciWorkflow: "ci.yml" });
const API = "gh api repos/{owner}/{repo}/actions";
const LOG = "gh api --allow-escape-sequences repos/{owner}/{repo}/actions/jobs";

const run = (id: number, conclusion: string, run_attempt = 1, head_branch = "topic") => ({
  id,
  run_attempt,
  conclusion,
  head_branch,
  head_sha: `sha${id}`,
});

// seconds 秒かかった job
const job = (id: number, name: string, conclusion: string, seconds = 60) => ({
  id,
  name,
  conclusion,
  started_at: "2026-12-24T00:00:00Z",
  completed_at: new Date(Date.UTC(2026, 11, 24, 0, 0, seconds)).toISOString(),
});

const jobs = (...list: ReturnType<typeof job>[]) => JSON.stringify({ jobs: list });

// CI のログの1行。時刻が付き、色も付いている
const line = (text: string) => `2026-12-24T00:00:00.1234567Z \u001b[31m${text}\u001b[39m`;
const fail = (test: string) => line(` FAIL   unit  ${test}`);

const MAIN = run(9, "success", 1, "main");
const ON_MAIN = {
  [`${API}/runs/9/jobs`]: jobs(job(90, "static", "success", 40), job(91, "test", "success", 80)),
  [`${LOG}/91/logs`]: [
    line(" ✓  unit  src/a.test.ts (12 tests | 1 skipped) 900ms"),
    line(" ✓  unit  src/b.test.ts (1 test) 1200ms"),
    line("   ✓ 速い方 310ms"),
    line("   ✓ 遅い方 800ms"),
    line("   ✓ 時間の出ないもの"),
    line(" Test Files  2 passed (2)"),
    line("      Tests  13 passed (13)"),
  ].join("\n"),
};

const history = (runs: ReturnType<typeof run>[], outputs: Record<string, string> = {}) =>
  fakeShell([], {
    [`${API}/workflows/ci.yml/runs`]: JSON.stringify({ workflow_runs: [...runs, MAIN] }),
    ...ON_MAIN,
    ...outputs,
  });

const printed = () => vi.mocked(console.log).mock.calls.flat().map(String);

// 見出し(初めの部分)の下の行。次の空の行まで
function under(title: string): string[] {
  const lines = printed();
  const start = lines.findIndex((text) => text.startsWith(title)) + 1;
  if (start === 0) throw new Error(`"${title}" was not printed`);
  return lines.slice(start, lines.indexOf("", start)).map((text) => text.trim());
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("落ちたテスト", () => {
  const UNSTEADY = "Failed, and passed at the same commit";
  const OTHERS = "Failed, and not tried again until it passed";

  it("やり直して通ったものと、通っていないものを分け、多く落ちたものから出す", () => {
    const shell = history(
      [run(1, "success", 2), run(2, "success", 2, "other"), run(3, "failure")],
      {
        [`${API}/runs/1/attempts/1/jobs`]: jobs(job(11, "test", "failure")),
        [`${API}/runs/1/attempts/2/jobs`]: jobs(job(12, "test", "success")),
        [`${API}/runs/2/attempts/1/jobs`]: jobs(job(21, "test", "failure")),
        [`${API}/runs/2/attempts/2/jobs`]: jobs(job(22, "test", "success")),
        [`${API}/runs/3/attempts/1/jobs`]: jobs(
          job(31, "test", "failure"),
          job(32, "static", "success"),
          job(33, "auto-merge", "skipped"),
        ),
        [`${API}/runs/1/jobs`]: jobs(),
        [`${API}/runs/2/jobs`]: jobs(),
        [`${LOG}/11/logs`]: [fail("b.test.ts > く"), fail("a.test.ts > よ")].join("\n"),
        [`${LOG}/21/logs`]: fail("a.test.ts > よ"),
        [`${LOG}/31/logs`]: [fail("c.test.ts > だめ"), fail("a.test.ts > よ")].join("\n"),
      },
    );
    expect(main([], shell, settings)).toBe(0);
    expect(under(UNSTEADY)).toEqual([
      "unit a.test.ts > よ (in 1 topic, 2 other, 3 topic)",
      "unit b.test.ts > く (in 1 topic)",
    ]);
    expect(under(OTHERS)).toEqual(["unit c.test.ts > だめ (in 3 topic)"]);
  });

  it("テストの外で落ちた job と、ログを読めない job も出す", () => {
    const shell = history([run(1, "failure"), run(2, "failure")], {
      [`${API}/runs/1/attempts/1/jobs`]: jobs(job(11, "static", "failure")),
      [`${API}/runs/2/attempts/1/jobs`]: jobs(job(21, "test", "failure")),
      [`${LOG}/11/logs`]: line("error TS2322"),
    });
    const attempt: typeof shell.attempt = (command, args) =>
      args.at(-1)?.includes("/21/")
        ? { succeeded: false, output: "gh: HTTP 410", stopped: false }
        : shell.attempt(command, args);
    expect(main([], { ...shell, attempt }, settings)).toBe(0);
    expect(under(OTHERS)).toEqual([
      "the job static, outside the tests (in 1 topic)",
      "the job test (its log can't be read) (in 2 topic)",
    ]);
  });

  it("ログの色の指定を知らない古い gh では、指定なしで読む", () => {
    const shell = history([run(1, "failure")], {
      [`${API}/runs/1/attempts/1/jobs`]: jobs(job(11, "test", "failure")),
      [`${API}/jobs/11/logs`]: fail("a.test.ts > よ"),
      [`${API}/jobs/91/logs`]: ON_MAIN[`${LOG}/91/logs`] ?? "",
    });
    const attempt: typeof shell.attempt = (command, args) =>
      args.includes("--allow-escape-sequences")
        ? { succeeded: false, output: "unknown flag: --allow-escape-sequences", stopped: false }
        : shell.attempt(command, args);
    expect(main([], { ...shell, attempt }, settings)).toBe(0);
    expect(under(OTHERS)).toEqual(["unit a.test.ts > よ (in 1 topic)"]);
  });
});

it("job ごとに、通った回の時間の真ん中と、一番長いものを出す", () => {
  const shell = history([run(1, "success"), run(2, "success"), run(3, "cancelled")], {
    [`${API}/runs/1/jobs`]: jobs(job(11, "test", "success", 200), job(12, "auto-merge", "skipped")),
    [`${API}/runs/2/jobs`]: jobs(job(21, "test", "success", 100)),
  });
  expect(main([], shell, settings)).toBe(0);
  expect(under("Seconds that each job took")).toEqual([
    "test: 100 in the middle, 200 at most",
    "static: 40 in the middle, 40 at most",
  ]);
});

it("時間は、通った回の新しい方から20回だけ見る", () => {
  const passed = Array.from({ length: 21 }, (_, i) => run(100 + i, "success"));
  const seconds = (i: number) => (i < 20 ? 100 : 200);
  const times = passed.map(({ id }, i) => [
    `${API}/runs/${id}/jobs`,
    jobs(job(id, "test", "success", seconds(i))),
  ]);
  expect(main([], history(passed, Object.fromEntries(times)), settings)).toBe(0);
  expect(under("Seconds that each job took")).toEqual(["test: 100 in the middle, 100 at most"]);
});

it("main の最後の回のコミットと、流れたテストの数を出す", () => {
  expect(main([], history([run(1, "cancelled")]), settings)).toBe(0);
  expect(printed()).toContain("The last run on main that passed, at sha9");
  expect(under("The last run on main")).toEqual([
    "Test Files 2 passed (2)",
    "Tests 13 passed (13)",
  ]);
});

it("既定のブランチが main でなければ、そこの最後の回を見る", () => {
  const trunk = { ...run(9, "success", 1, "trunk"), head_sha: "sha9" };
  const shell = fakeShell([], {
    ...TRUNK,
    [`${API}/workflows/ci.yml/runs`]: JSON.stringify({ workflow_runs: [trunk] }),
    ...ON_MAIN,
  });
  expect(main([], shell, settings)).toBe(0);
  expect(printed()).toContain("The last run on trunk that passed, at sha9");
});

it("main の最後の回から、遅いファイルとテストを、遅いものから出す", () => {
  expect(main([], history([]), settings)).toBe(0);
  expect(under("Slowest files")).toEqual([
    "1200ms unit src/b.test.ts (1 test)",
    "900ms unit src/a.test.ts (12 tests | 1 skipped)",
  ]);
  expect(under("Slowest tests")).toEqual(["800ms 遅い方", "310ms 速い方"]);
});

it("遅いテストは、15個まで出す", () => {
  const slow = Array.from({ length: 16 }, (_, i) => line(`   ✓ テスト${i} ${400 + i}ms`));
  slow.push(line(" Tests  16 passed (16)"));
  expect(main([], history([], { [`${LOG}/91/logs`]: slow.join("\n") }), settings)).toBe(0);
  const shown = under("Slowest tests");
  expect(shown).toHaveLength(15);
  expect(shown.at(-1)).toBe("401ms テスト1");
});

it("設定にワークフローの名前がなければ、どのワークフローの回も読む", () => {
  const other = run(10, "success", 1, "main");
  const shell = fakeShell([], {
    [`${API}/runs?per_page=100`]: JSON.stringify({ workflow_runs: [other, MAIN] }),
    // テストのない、ほかのワークフロー
    [`${API}/runs/10/jobs`]: jobs(job(100, "codeql", "success")),
    ...ON_MAIN,
    [`${API}/runs/9/jobs`]: jobs(job(91, "test", "success"), job(90, "static", "success")),
  });
  expect(main([], shell, () => ({}))).toBe(0);
  expect(printed()).toContain("The last run on main that passed, at sha9");
});

it("結果のない回が続けば、10回でやめて、そう言う", () => {
  const others = Array.from({ length: 10 }, (_, i) => run(100 + i, "success", 1, "main"));
  const none = Object.fromEntries(others.map(({ id }) => [`${API}/runs/${id}/jobs`, jobs()]));
  expect(main([], history(others, none), settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("in the last 10 runs on main"),
  );
});

it("main の回のログがなければ、そう伝えて 1 で終わる", () => {
  const runs = JSON.stringify({ workflow_runs: [run(1, "cancelled", 1, "main")] });
  expect(main([], fakeShell([], { [`${API}/workflows/ci.yml/runs`]: runs }), settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    "no log with the results of Vitest in the last 10 runs on main that passed, of the last 100 runs",
  );
});

it("GitHub から読めなければ、理由を出して 1 で終わる", () => {
  const first = `${API}/workflows/ci.yml/runs?per_page=100`;
  expect(main([], fakeShell([first]), settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(`failed: ${first}`);
});

it("引数があれば、使い方を出す", () => {
  const shell = fakeShell([]);
  expect(main(["50"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
