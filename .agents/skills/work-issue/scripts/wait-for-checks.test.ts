import { describe, expect, it, vi } from "vitest";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { check, CHECKS, fakePause, HEAD, JOB, listed, PASSED } from "./test/checks.ts";
import { CHECKS_START_TRIES, waitForChecks } from "./wait-for-checks.ts";

describe("waitForChecks", () => {
  // checks を読むたびに、answers の次のものが返る
  async function waitFor(base: string, answers: string[], outputs: Record<string, string> = {}) {
    const shell = fakeShell([], { [CHECKS]: answers, ...outputs });
    const found = await waitForChecks(shell, base, HEAD, fakePause(shell.ran));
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
    await expect(waitForChecks(shell, "main", HEAD, fakePause(shell.ran))).rejects.toThrow(
      `static and test on ${HEAD} weren't seen in ${CHECKS_START_TRIES} tries`,
    );
    expect(shell.ran.filter((line) => line === CHECKS)).toHaveLength(CHECKS_START_TRIES);
  });

  it("続けて決めた回数読めなければ、待つのをやめて止める", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell(Array<string>(CHECKS_START_TRIES).fill(CHECKS), { [CHECKS]: PASSED });
    await expect(waitForChecks(shell, "main", HEAD, fakePause(shell.ran))).rejects.toThrow(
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
    const { passed } = await waitForChecks(shell, "main", HEAD, fakePause(shell.ran));
    expect(passed).toBe(true);
    expect(console.error).toHaveBeenCalledWith(`failed: ${CHECKS}`);
    expect(shell.ran).toEqual([CHECKS, "(pause)", CHECKS]);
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

  it("ログを取れない job は、リンクと取れない理由を出し、残りの job のログも出す", async () => {
    const failed = listed(check(111, "static", "failure"), check(222, "test", "failure"));
    const shell = fakeShell(["gh run view --job 111 --log"], {
      [CHECKS]: failed,
      "gh run view --job 111 --log-failed": "",
      "gh run view --job 111 --log": "log not found: 111",
      "gh run view --job 222 --log-failed": "Error: boom",
    });
    const { report } = await waitForChecks(shell, "main", HEAD, fakePause(shell.ran));
    expect(report.slice(2)).toEqual([
      `=== not passed: ${JOB}/111\nlog not found: 111`,
      `=== not passed: ${JOB}/222\nError: boom`,
    ]);
  });
});
