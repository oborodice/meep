import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  CHECKS_START_TRIES,
  catchUpWithBase,
  checkSections,
  main,
  openPullRequest,
  TEMPLATE,
  waitForChecks,
} from "./publish.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

const API = "gh api repos/{owner}/{repo}/";
// どのブランチの PR を探すかは、頼み方の終わりに入る
const LIST =
  `${API}pulls?state=open&per_page=100 --paginate ` +
  '--jq .[] | select(.head.ref == "fix" and .head.repo.id == .base.repo.id)';
const OPEN = '{"number":42,"base":"main"}';
const URL = "https://github.com/owner/repo/pull/42";
const HEAD = "fed987";
const CHECKS = `${API}commits/${HEAD}/check-runs?per_page=100 --paginate --jq .check_runs[] | {id, name, status, conclusion, url: .html_url}`;
const UNLOCK = "git worktree unlock /work/fix";
const JOB = "https://github.com/owner/repo/actions/runs/9/job";
const FETCH = "git fetch -q origin refs/heads/main";
const REBASE = "git rebase -q origin/main";
const MARK = "git config --local --get-all branch.fix.mayBePublic";
const CONFLICTS = "git -c core.quotePath=false diff --name-only --diff-filter=U";
const create = (base: string, body: string) =>
  `${API}pulls -F body=@${body} -f title=題 -f base=${base} -f head=fix --jq .html_url`;
const edit = (body: string) => `${API}pulls/42 -X PATCH -F body=@${body} --jq .html_url`;

// 終わった check。conclusion が null なら、まだ動いている
const check = (id: number, name: string, conclusion: string | null = "success") => ({
  id,
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  url: `${JOB}/${id}`,
});
// gh は、check を1行に1つずつ出す
const listed = (...checks: object[]) => checks.map((each) => JSON.stringify(each)).join("\n");
const PASSED = listed(check(1, "static"), check(2, "test"));

// ほかに決めない限り、どのテストでも同じ答え
const fake = (fails: string[], outputs: Record<string, string | string[]> = {}) =>
  fakeShell(fails, {
    "git branch --show-current": "fix",
    "git rev-parse --show-toplevel": "/work/fix",
    "git rev-parse HEAD": HEAD,
    [MARK]: "true",
    [CHECKS]: PASSED,
    ...outputs,
  });

const COMMENT = "<!-- 2つ目に書くこと -->";
const FORM = ["Closes #", "## First", "<!-- 1つ目に書くこと -->", "## Second part", COMMENT].join(
  "\n\n",
);
const BODY = ["Closes #1.", "## First", "- a", "## Second part", "Nothing"].join("\n\n");
// 本文の終わりに付く署名
const SIGNED =
  "\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/x";

describe("checkSections", () => {
  it("形にある節がどれも書かれていれば、ほかの節や署名があっても、止めない", () => {
    const extra = BODY.replace("## Second part", "## The cause\n\n- b\n\n## Second part");
    expect(() => checkSections(extra + SIGNED, FORM)).not.toThrow();
  });

  it("行の終わりが CRLF でも、止めない", () => {
    expect(() => checkSections(BODY.replaceAll("\n", "\r\n"), FORM)).not.toThrow();
  });

  it.each([
    ["節がない", BODY.replace("## Second part", "")],
    ["節が空", BODY.replace("Nothing", "")],
    ["最後の節が空で、後に署名がある", BODY.replace("Nothing", "") + SIGNED],
    ["節が形の説明のまま", BODY.replace("Nothing", COMMENT)],
    ["最後の節が形の説明のままで、後に署名がある", BODY.replace("Nothing", COMMENT) + SIGNED],
    ["節に、書いたものと並んで形の説明が残っている", BODY.replace("Nothing", `${COMMENT}\n\n- b`)],
    [
      "節の名前が、文の中や、ほかの段の見出しにあるだけ",
      BODY.replace("## S", "### Second part\n\nSee ## S"),
    ],
  ])("%sなら、その節だけを挙げて止める", (_, body) => {
    expect(() => checkSections(body, FORM)).toThrow(`isn't filled in under "## Second part";`);
  });

  it("空の本文では、形にある節を全部挙げて止める", () => {
    expect(() => checkSections("", FORM)).toThrow(
      `isn't filled in under "## First", "## Second part";`,
    );
  });

  it("GitHub が使う形は、書かないままなら止まり、どの節も書けば通る", () => {
    const template = readFileSync(TEMPLATE, "utf8");
    expect(() => checkSections(template, template)).toThrow("isn't filled in");
    const filled = template.replaceAll(/<!--.*?-->/gs, "Nothing");
    expect(() => checkSections(filled, template)).not.toThrow();
  });
});

describe("catchUpWithBase", () => {
  it("base を取ってきて、その上に載せ直し、型・lint・書式を確かめる", () => {
    const shell = fake([]);
    expect(catchUpWithBase(shell, "main")).toBe(true);
    expect(shell.ran[0]).toBe(FETCH);
    expect(shell.ran.slice(shell.ran.indexOf(REBASE))).toEqual([
      REBASE,
      "git log --format=%s origin/main..",
      "npm run -s check",
      "npm run -s lint",
      "npm run -s format:check",
    ]);
  });

  it("まとめられていない fixup が残っていれば、確かめずに止める", () => {
    const shell = fake([], { "git log --format=%s origin/main..": "fixup! Add a" });
    expect(() => catchUpWithBase(shell, "main")).toThrow("fixup! Add a");
    expect(shell.ran.some((line) => line.startsWith("npm"))).toBe(false);
  });

  it("確かめが落ちれば、false を返す", () => {
    expect(catchUpWithBase(fake(["npm run -s check"]), "main")).toBe(false);
  });

  it("ぶつかれば、ぶつかったファイルを挙げて、確かめずに止める", () => {
    const shell = fake([REBASE], { [CONFLICTS]: "docs/CONTRIBUTING.md" });
    expect(() => catchUpWithBase(shell, "main")).toThrow("conflicts in:\ndocs/CONTRIBUTING.md");
    expect(shell.ran.some((line) => line.startsWith("npm"))).toBe(false);
  });

  it("取ってこられなければ、載せ直さずに止める", () => {
    const shell = fake([FETCH, FETCH]);
    expect(() => catchUpWithBase(shell, "main")).toThrow(FETCH);
    expect(shell.ran).not.toContain(REBASE);
  });
});

describe("openPullRequest", () => {
  it("開いた PR がなければ、push して、題と本文で作る", () => {
    const shell = fake([], { [create("main", "body.md")]: URL });
    expect(openPullRequest(shell, "main", "body.md", "題")).toBe(URL);
    expect(shell.ran.slice(-2)).toEqual(["git push -q origin fix", create("main", "body.md")]);
  });

  it("開いた PR がなく、題もなければ、push せずに止める", () => {
    const shell = fake([]);
    expect(() => openPullRequest(shell, "main", "body.md")).toThrow("needs a title");
    expect(shell.ran.some((line) => line.startsWith("git push"))).toBe(false);
  });

  it("開いた PR があれば、上書きを確かめて push し、本文と題を書き換える", () => {
    const withTitle = `${API}pulls/42 -X PATCH -F body=@body.md -f title=新しい題 --jq .html_url`;
    const shell = fake([], { [LIST]: OPEN, [withTitle]: URL });
    expect(openPullRequest(shell, "main", "body.md", "新しい題")).toBe(URL);
    expect(shell.ran.slice(-2)).toEqual(["git push -q --force-with-lease origin fix", withTitle]);
  });

  it("開いた PR があり、題がなければ、本文だけを書き換える", () => {
    const shell = fake([], { [LIST]: OPEN });
    openPullRequest(shell, "main", "body.md");
    expect(shell.ran.at(-1)).toBe(edit("body.md"));
  });

  it.each([
    ["まだなく", "", "git push -q origin fix"],
    ["開いていて", OPEN, "git push -q --force-with-lease origin fix"],
  ])("PR が%s、push できなければ、PR に触らずに止める", (_, listed, push) => {
    const shell = fake([push], { [LIST]: listed });
    expect(() => openPullRequest(shell, "main", "body.md", "題")).toThrow(push);
    expect(shell.ran.at(-1)).toBe(push);
  });
});

// 間を置く代わりに、置いたことを覚える
function fakePause(ran: string[]) {
  return async () => void ran.push("(pause)");
}

describe("waitForChecks", () => {
  // checks を読むたびに、answers の次のものが返る
  async function waitFor(base: string, answers: string[], outputs: Record<string, string> = {}) {
    const shell = fake([], { [CHECKS]: answers, ...outputs });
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
    const shell = fake([], { [CHECKS]: [...never, PASSED] });
    await expect(waitForChecks(shell, "main", HEAD, fakePause(shell.ran))).rejects.toThrow(
      `static and test on ${HEAD} weren't seen in ${CHECKS_START_TRIES} tries`,
    );
    expect(shell.ran.filter((line) => line === CHECKS)).toHaveLength(CHECKS_START_TRIES);
  });

  it("続けて決めた回数読めなければ、待つのをやめて止める", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake(Array<string>(CHECKS_START_TRIES).fill(CHECKS));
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
    const shell = fake([CHECKS]);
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
    const shell = fake(["gh run view --job 111 --log"], {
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

describe("main", () => {
  // ほかのテストと違う PR の番号と本文のファイル
  const CREATE = create("main", "round.md");
  const NEW_URL = "https://github.com/owner/repo/pull/57";
  // 本文のファイルの中身を body として動かす。ほかのファイルは読めない
  const run = (args: string[], shell: ReturnType<typeof fake>, body = BODY) => {
    const files: Record<string, string> = { "round.md": body, [TEMPLATE]: FORM };
    const read = (path: string) => {
      const text = files[path];
      if (text === undefined) throw new Error(`no such file: ${path}`);
      return text;
    };
    return main(args, shell, read, fakePause(shell.ran));
  };

  it("本文と題を渡せば、その本文と題で PR を作り、その PR の CI が通るのを待つ", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [CREATE]: NEW_URL });
    expect(await run(["round.md", "題"], shell)).toBe(0);
    expect(shell.ran).toContain(CREATE);
    expect(shell.ran).toContain(CHECKS);
    expect(console.log).toHaveBeenCalledWith(NEW_URL);
    expect(console.log).toHaveBeenCalledWith(`success\tstatic\t${JOB}/1`);
  });

  it("まだマージされていない PR のブランチから作り始めたなら、その上に載せ直し、そこへ向けて PR を作る", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const intoFirst = create("first", "round.md");
    const shell = fake([], {
      "git for-each-ref": "first",
      [`${API}pulls?state=all`]: '{"state":"open"}',
      [CHECKS]: [`${PASSED}\n${listed(check(3, "assign", null))}`, PASSED],
      "git merge-base --fork-point origin/first HEAD": "abc123",
      [intoFirst]: NEW_URL,
    });
    expect(await run(["round.md", "題"], shell)).toBe(0);
    expect(shell.ran).toContain("git rebase -q --onto origin/first abc123");
    expect(shell.ran).toContain(intoFirst);
    // 全部の checks を待つ
    expect(shell.ran).toContain("(pause)");
  });

  it("出してはいけない印のあるブランチなら、GitHub に何も送らずに、理由を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([], { [MARK]: "false", [CREATE]: NEW_URL });
    expect(await run(["round.md", "題"], shell)).toBe(1);
    expect(shell.ran.filter((line) => /^(gh|git push)/.test(line))).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("nothing was pushed"));
  });

  it("--make-public を渡せば、出してはいけない印のあるブランチでも PR を作る", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [MARK]: "false", [CREATE]: NEW_URL });
    expect(await run(["--make-public", "round.md", "題"], shell)).toBe(0);
    expect(shell.ran).toContain(CREATE);
  });

  it("必須の checks が通れば、worktree の印を外す", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN });
    await run(["round.md"], shell);
    expect(shell.ran.at(-1)).toBe(UNLOCK);
  });

  it("印のない worktree でも、必須の checks が通れば 0 で終わる", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await run(["round.md"], fake([UNLOCK], { [LIST]: OPEN }))).toBe(0);
  });

  it("本文だけを渡せば、開いた PR の本文だけを書き換える", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN });
    expect(await run(["round.md"], shell)).toBe(0);
    expect(shell.ran).toContain(edit("round.md"));
  });

  it("必須の checks がまだ出ていなければ、渡した間を置く", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN, [CHECKS]: ["", PASSED] });
    await run(["round.md"], shell);
    expect(shell.ran).toContain("(pause)");
  });

  it("必須の checks が落ちれば、印は付けたまま、落ちた job のログを出して、1 で終わる", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], {
      [LIST]: OPEN,
      [CHECKS]: listed(check(111, "static", "failure"), check(2, "test")),
      "gh run view --job 111 --log-failed": "Error: boom",
    });
    expect(await run(["round.md"], shell)).toBe(1);
    expect(console.log).toHaveBeenCalledWith(`=== not passed: ${JOB}/111\nError: boom`);
    expect(shell.ran).not.toContain(UNLOCK);
  });

  it("渡した本文に、形にある節が欠けていれば、何も動かさずに、その節を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN });
    expect(await run(["round.md"], shell, BODY.replace("## First", ""))).toBe(1);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(`isn't filled in under "## First"`),
    );
  });

  it("本文のファイルを読めなければ、何も動かさずに、理由を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN });
    expect(await run(["gone.md"], shell)).toBe(1);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith("no such file: gone.md");
  });

  it("載せ直してから push する", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN });
    await run(["round.md"], shell);
    expect(shell.ran.indexOf(REBASE)).toBeLessThan(
      shell.ran.indexOf("git push -q --force-with-lease origin fix"),
    );
  });

  it("載せ直した後のコミットの checks を待つ", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: OPEN });
    await run(["round.md"], shell);
    expect(shell.ran.indexOf("git rev-parse HEAD")).toBeGreaterThan(shell.ran.indexOf(REBASE));
  });

  it("載せ直した後の確かめが落ちれば、push せずに 1 で終わる", async () => {
    const shell = fake(["npm run -s lint"], { [LIST]: OPEN });
    expect(await run(["round.md"], shell)).toBe(1);
    expect(shell.ran.some((line) => line.startsWith("git push"))).toBe(false);
  });

  it("載せ直しがぶつかれば、push せずに、ぶつかったファイルを出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([REBASE], { [LIST]: OPEN, [CONFLICTS]: "src/App.svelte" });
    expect(await run(["round.md"], shell)).toBe(1);
    expect(shell.ran.some((line) => line.startsWith("git push"))).toBe(false);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("src/App.svelte"));
  });

  it("PR を作れなければ、理由を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([]);
    expect(await run(["round.md"], shell)).toBe(1);
    expect(console.error).toHaveBeenCalledWith("a new pull request needs a title");
  });

  it.each([[[]], [["round.md", "題", "副題"]], [["--draft", "round.md"]]])(
    "引数が %j なら、何も送らずに、使い方を出して 2 で終わる",
    async (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const shell = fake([]);
      expect(await run(args, shell)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: node .claude/skills/work-issue/scripts/publish.ts"),
      );
    },
  );
});
