import { describe, expect, it, vi } from "vitest";
import { GITHUB_TIME_LIMIT_MS } from "./github-list.ts";
import { SETTINGS_FILE } from "./read-settings.ts";
import { isAsking, TRUNK } from "./test/default-branch.ts";
import { fakeShell } from "./test/fake-shell.ts";
import {
  check,
  CHECKS,
  CI,
  fakePause,
  HEAD,
  JOB,
  listed,
  NO_CI,
  PASSED,
  UNNAMED_CI,
} from "./test/checks.ts";
import { startIn } from "./test/project.ts";
import {
  CHECKS_START_TRIES,
  type Ci,
  CiNotStarted,
  readCi,
  SETTLED_TRIES,
  waitForChecks,
} from "./wait-for-checks.ts";

describe("waitForChecks", () => {
  // checks を読むたびに、answers の次のものが返る
  async function waitFor(base: string, answers: string[], outputs: Record<string, string> = {}) {
    const shell = fakeShell([], { [CHECKS]: answers, ...outputs });
    const found = await waitForChecks(shell, CI, base, HEAD, fakePause(shell.ran));
    return { ...found, pauses: shell.ran.filter((line) => line === "(pause)").length };
  }

  it("必須の checks が通れば、待たないものも入れて全部の checks を並べ、通ったとする", async () => {
    const others = [check(3, "auto-merge", null), check(4, "assign", "failure")];
    expect(await waitFor("main", [`${PASSED}\n${listed(...others)}`])).toEqual({
      passed: true,
      report: [
        `success\tstatic\t${JOB}/1`,
        `success\ttest\t${JOB}/2`,
        `in_progress\tauto-merge\t${JOB}/3`,
        `failure\tassign\t${JOB}/4`,
      ],
      pauses: 0,
    });
  });

  it("main に入らない PR では、必須の checks が決まっていないため、全部の checks を待つ", async () => {
    const waiting = `${PASSED}\n${listed(check(3, "assign", null))}`;
    const failed = `${PASSED}\n${listed(check(3, "assign", "failure"))}`;
    const { passed, pauses } = await waitFor("first", [waiting, failed]);
    expect({ passed, pauses }).toEqual({ passed: false, pauses: 1 });
  });

  it.each([
    ["main", "まだ1つも出ていなければ", ""],
    ["main", "CI より先に終わる別の check だけなら", listed(check(3, "assign"))],
    ["main", "CI のうち1つだけなら", listed(check(1, "static"))],
    ["main", "必須のものが終わっていなければ", listed(check(1, "static"), check(2, "test", null))],
    ["first", "まだ1つも出ていなければ", ""],
    ["first", "CI より先に終わる別の check だけなら", listed(check(3, "assign"))],
  ])("%s に入る PR の checks が%s、間を置いて見直す", async (base, _, first) => {
    const { passed, pauses } = await waitFor(base, [first, first, PASSED]);
    expect({ passed, pauses }).toEqual({ passed: true, pauses: 2 });
  });

  it("続けて決めた回数見直しても、CI の checks が出そろわなければ(CI が動いていない)、止める", async () => {
    // CI が動かなくても、担当者を付けるものは出る。答えの後に通ったものを置き、止まらない間違いでも、待ち続けずに落ちるようにする
    const never = Array<string>(CHECKS_START_TRIES).fill(listed(check(3, "assign")));
    const shell = fakeShell([], { [CHECKS]: [...never, PASSED] });
    await expect(waitForChecks(shell, CI, "main", HEAD, fakePause(shell.ran))).rejects.toThrow(
      `static and test on ${HEAD} weren't seen in ${CHECKS_START_TRIES} tries`,
    );
    expect(shell.ran.filter((line) => line === CHECKS)).toHaveLength(CHECKS_START_TRIES);
  });

  // 失敗と、答えを決めて、渡した回数(2)で始まっていないとするときに、投げられるもの
  async function stopAfterTwo(ci: Ci, answers: string[], fails: string[] = []) {
    const shell = fakeShell(fails, { [CHECKS]: [...answers, PASSED] });
    const error: unknown = await waitForChecks(
      shell,
      ci,
      "main",
      HEAD,
      fakePause(shell.ran),
      2,
    ).catch((thrown: unknown) => thrown);
    return { error, tries: shell.ran.filter((line) => line === CHECKS).length };
  }

  it.each([
    ["1つも出ない", UNNAMED_CI, ""],
    ["CI でないものだけが出た", CI, listed(check(3, "assign"))],
  ])("読めて、%sときは、渡した回数で、CI が始まっていないと知らせる", async (_, ci, answer) => {
    const { error, tries } = await stopAfterTwo(ci, [answer, answer]);
    expect(error).toBeInstanceOf(CiNotStarted);
    expect(tries).toBe(2);
  });

  it("渡した回数より長く読めなかった後に、読めて1つも出ていなければ、すぐに、始まっていないと知らせる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { error, tries } = await stopAfterTwo(CI, ["", "", "", ""], [CHECKS, CHECKS, CHECKS]);
    expect(error).toBeInstanceOf(CiNotStarted);
    expect(tries).toBe(4);
  });

  it.each([
    ["CI の一部だけが出た", listed(check(1, "static")), []],
    ["読めない", "", Array<string>(CHECKS_START_TRIES).fill(CHECKS)],
  ])("%sときは、渡した回数では止まらず、始まっていないとも言わない", async (_, answer, fails) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const answers = Array<string>(CHECKS_START_TRIES).fill(answer);
    const { error, tries } = await stopAfterTwo(CI, answers, fails);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(CiNotStarted);
    expect(tries).toBe(CHECKS_START_TRIES);
  });

  it("続けて決めた回数読めなければ、待つのをやめて止める", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell(Array<string>(CHECKS_START_TRIES).fill(CHECKS), { [CHECKS]: PASSED });
    await expect(waitForChecks(shell, CI, "main", HEAD, fakePause(shell.ran))).rejects.toThrow(
      "couldn't be read",
    );
  });

  it("出そろった後は、終わるまで、決めた回数より長くても待つ", async () => {
    const running = listed(check(1, "static"), check(2, "test", null));
    const answers = [...Array<string>(CHECKS_START_TRIES + 1).fill(running), PASSED];
    expect((await waitFor("main", answers)).passed).toBe(true);
  });

  it("CI の checks が見えない回が、間をあけて決めた回数に届いても、待ち続ける", async () => {
    const running = listed(check(1, "static"), check(2, "test", null));
    const almost = Array<string>(CHECKS_START_TRIES - 1).fill("");
    expect((await waitFor("main", [...almost, running, "", PASSED])).passed).toBe(true);
  });

  it("待つ間に読めないことがあっても、理由を出して待ち続ける", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([CHECKS], { [CHECKS]: PASSED });
    const { passed } = await waitForChecks(shell, CI, "main", HEAD, fakePause(shell.ran));
    expect(passed).toBe(true);
    expect(console.error).toHaveBeenCalledWith(`failed: ${CHECKS}`);
    const ran = shell.ran.filter((command) => !isAsking(command));
    expect(ran).toEqual([CHECKS, "(pause)", CHECKS]);
  });

  it("同じコミットで CI が2度動いていれば、並ぶ順によらず、名前ごとに新しい方だけを見る", async () => {
    const old = [check(1, "static", "cancelled"), check(2, "test", "cancelled")];
    const { passed, report } = await waitFor("main", [
      listed(check(4, "test"), ...old, check(3, "static")),
    ]);
    expect(passed).toBe(true);
    expect(report.toSorted()).toEqual([`success\tstatic\t${JOB}/3`, `success\ttest\t${JOB}/4`]);
  });

  it.each(["neutral", "skipped"])(
    "%s で終わったものは、GitHub と同じに、通ったとする",
    async (end) => {
      const checks = listed(check(1, "static", end), check(2, "test"));
      expect((await waitFor("main", [checks])).passed).toBe(true);
    },
  );

  it.each(["action_required", "stale", "startup_failure"])(
    "%s で終わったものは、通ったとしない",
    async (end) => {
      const checks = JSON.stringify({ ...check(1, "static"), conclusion: end });
      expect((await waitFor("main", [`${checks}\n${listed(check(2, "test"))}`])).passed).toBe(
        false,
      );
    },
  );

  it("既定のブランチが main でなくても、そこに入る PR では、必須のものだけを待つ", async () => {
    const checks = listed(check(1, "static"), check(2, "test"), check(3, "other", null));
    const trunk = { ...TRUNK };
    expect((await waitFor("trunk", [checks], trunk)).passed).toBe(true);
  });

  it("落ちれば、落ちた job ごとに、checks の後にログの終わりを出す", async () => {
    const longLog = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join("\n");
    const failed = listed(check(111, "static", "failure"), check(222, "test", "timed_out"));
    const { passed, report } = await waitFor("main", [failed], {
      "gh run view --job 111 --log-failed": longLog,
      "gh run view --job 222 --log-failed": "Error: boom",
    });
    expect(passed).toBe(false);
    expect(report).toHaveLength(4);
    // 長いログは、終わりだけ
    const first = report[2]!.split("\n");
    expect(first[0]).toBe(`=== not passed: ${JOB}/111`);
    expect(first.at(-1)).toBe("line 100");
    expect(first).not.toContain("line 1");
    expect(report[3]).toBe(`=== not passed: ${JOB}/222\nError: boom`);
  });

  it("1つが先に落ちても、残りが終わるのを待ち、落ちた全部のログを出す", async () => {
    const { passed, report, pauses } = await waitFor("main", [
      listed(check(1, "static", "failure"), check(2, "test", null)),
      listed(check(1, "static", "failure"), check(2, "test", "failure")),
    ]);
    expect({ passed, pauses }).toEqual({ passed: false, pauses: 1 });
    expect(report.filter((part) => part.startsWith("=== not passed"))).toHaveLength(2);
  });

  it("job が取り消されれば(制限時間で止められたときも)、通ったとせず、ログ全体の終わりを出す", async () => {
    const cancelled = listed(check(111, "static", "cancelled"), check(2, "test"));
    const { passed, report } = await waitFor("main", [cancelled], {
      "gh run view --job 111 --log-failed": "",
      "gh run view --job 111 --log": "last test\nThe operation was canceled.\n",
    });
    expect(passed).toBe(false);
    expect(report.at(-1)).toBe(
      `=== not passed: ${JOB}/111\nlast test\nThe operation was canceled.`,
    );
  });

  it("checks もログも、答えを待つ上限を付けて読む", async () => {
    const shell = fakeShell([], {
      [CHECKS]: listed(check(1, "static", "failure"), check(2, "test")),
    });
    const read = vi.spyOn(shell, "read");
    const attempt = vi.spyOn(shell, "attempt");
    await waitForChecks(shell, CI, "main", HEAD, fakePause(shell.ran));
    const limits = [...read.mock.calls, ...attempt.mock.calls].map((call) => call[3]);
    // checks、既定のブランチの2通りの調べ方、ログの2通りの頼み方
    expect(limits).toEqual(Array(5).fill(GITHUB_TIME_LIMIT_MS));
  });

  it("既定のブランチを聞く間に上限で止められても、わけを出して、待ち続ける", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([], { [CHECKS]: PASSED });
    const reason = "GitHub didn't answer within 60 seconds";
    vi.spyOn(shell, "attempt").mockReturnValueOnce({
      succeeded: false,
      output: reason,
      stopped: true,
    });
    const { passed } = await waitForChecks(shell, CI, "main", HEAD, fakePause(shell.ran));
    expect(passed).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(reason));
    expect(shell.ran.filter((command) => !isAsking(command))).toEqual([CHECKS, "(pause)", CHECKS]);
  });

  it("ログを取れない job は、リンクと取れない理由を出し、残りの job のログも出す", async () => {
    const failed = listed(check(111, "static", "failure"), check(222, "test", "failure"));
    const shell = fakeShell(["gh run view --job 111 --log"], {
      [CHECKS]: failed,
      "gh run view --job 111 --log-failed": "",
      "gh run view --job 111 --log": "log not found: 111",
      "gh run view --job 222 --log-failed": "Error: boom",
    });
    const { report } = await waitForChecks(shell, CI, "main", HEAD, fakePause(shell.ran));
    expect(report.slice(2)).toEqual([
      `=== not passed: ${JOB}/111\nlog not found: 111`,
      `=== not passed: ${JOB}/222\nError: boom`,
    ]);
  });
});

describe("必須の checks の名前がわからないとき", () => {
  const build = check(1, "build");
  const settled = (last: string) => Array<string>(SETTLED_TRIES + 1).fill(last);
  // checks を読むたびに、answers の次のものが返る
  async function waitFor(ci: Ci, answers: string[], fails: string[] = []) {
    const shell = fakeShell(fails, { [CHECKS]: answers });
    const found = await waitForChecks(shell, ci, "main", HEAD, fakePause(shell.ran));
    return { ...found, pauses: shell.ran.filter((line) => line === "(pause)").length };
  }

  it("全部の checks を待ち、決めた回数見直しても増えなければ、終わったとする", async () => {
    const running = listed(build, check(2, "e2e", null));
    const failed = listed(build, check(2, "e2e", "failure"));
    expect((await waitFor(UNNAMED_CI, [...settled(running), ...settled(failed)])).passed).toBe(
      false,
    );
    expect(await waitFor(UNNAMED_CI, settled(listed(build)))).toMatchObject({
      passed: true,
      pauses: SETTLED_TRIES,
    });
  });

  it("先に終わった check の後に別の check が出れば、それも待つ", async () => {
    const more = listed(build, check(2, "e2e", "failure"));
    const quiet = Array<string>(SETTLED_TRIES).fill(listed(build));
    expect((await waitFor(UNNAMED_CI, ["", ...quiet, ...settled(more)])).passed).toBe(false);
    // 先の job が長く動いた後でも、終わってから数える
    const running = settled(listed(check(1, "build", null)));
    const late = [...running, ...quiet, ...settled(more)];
    expect((await waitFor(UNNAMED_CI, late)).passed).toBe(false);
  });

  it("ワークフローがあるのに1つも出なければ、何も待たないと決める書き方を添えて止める", async () => {
    const never = Array<string>(CHECKS_START_TRIES).fill("");
    await expect(waitFor(UNNAMED_CI, [...never, PASSED])).rejects.toThrow(
      /^any checks on fed987 weren't seen[^]*set requiredChecks in .* to \[\]/,
    );
  });

  it.each([
    ["読めなかっただけのとき", UNNAMED_CI, Array<string>(CHECKS_START_TRIES).fill(CHECKS)],
    ["待つ checks の名前があるとき", CI, []],
  ])("%sは、1つも出なくても、何も待たないと決める書き方を勧めない", async (_, ci, unread) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const never = Array<string>(CHECKS_START_TRIES).fill("");
    await expect(waitFor(ci, [...never, PASSED], unread)).rejects.toThrow(/reasons are above\)$/);
  });

  it("CI のないプロジェクトでは、決めた回数見ても出なければ、そう言って、通ったとする", async () => {
    const { passed, report, pauses } = await waitFor(NO_CI, settled(""));
    expect({ passed, pauses }).toEqual({ passed: true, pauses: SETTLED_TRIES });
    expect(report.join()).toContain("no check ran");
  });

  it("CI がないように見えても、遅れて出た checks は待ち、読めないのは、ないこととしない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = listed(check(1, "elsewhere", "failure"));
    const unread = Array<string>(SETTLED_TRIES + 1).fill(CHECKS);
    const answers = [...unread.map(() => ""), "", ...settled(failed)];
    expect((await waitFor(NO_CI, answers, unread)).passed).toBe(false);
  });
});

it.each(["main", "first"])(
  "何も待たないと決めてあれば、%s に入る PR でも、checks を読まずに、そう言って、通ったとする",
  async (base) => {
    const shell = fakeShell([]);
    const { passed, report } = await waitForChecks(shell, [], base, HEAD, fakePause(shell.ran));
    expect(passed).toBe(true);
    expect(report.join()).toContain("no check is awaited");
    expect(shell.ran).toEqual([]);
  },
);

describe("readCi", () => {
  const ciOf = (files: Record<string, string>) => {
    startIn(files);
    return readCi();
  };

  it("プロジェクトの設定に、必須の checks の名前があれば、それを返す", () => {
    const named = (checks: string) => ({ [SETTINGS_FILE]: `{ "requiredChecks": ${checks} }` });
    expect(ciOf(named('["build", "e2e"]'))).toEqual(["build", "e2e"]);
    expect(ciOf(named("[]"))).toEqual([]);
  });

  it("名前がなければ、ワークフローがあるかだけを返す", () => {
    expect(ciOf({ ".github/workflows/ci.yml": "", [SETTINGS_FILE]: "{}" })).toEqual(UNNAMED_CI);
    expect(ciOf({ ".github/workflows/README.md": "" })).toEqual(NO_CI);
    expect(ciOf({})).toEqual(NO_CI);
  });
});
