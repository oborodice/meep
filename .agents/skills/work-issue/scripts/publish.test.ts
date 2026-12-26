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

const LIST = "gh pr list --head fix --state open --json number";
const URL = "https://github.com/owner/repo/pull/42";
const REPORTED = "gh pr checks 42 --required --json name --jq .[].name";
const CI = "static\ntest";
const WATCH = "gh pr checks 42 --required --watch";
const SHOW = "gh pr checks 42";
const UNLOCK = "git worktree unlock /work/fix";
const FAILED_LINKS = "gh pr checks 42 --required --json bucket,link";
const JOB = "https://github.com/owner/repo/actions/runs/9/job";
const FETCH = "git fetch -q origin refs/heads/main";
const REBASE = "git rebase -q origin/main";
const MARK = "git config --local --get-all branch.fix.mayBePublic";
const CONFLICTS = "git -c core.quotePath=false diff --name-only --diff-filter=U";

// ほかに決めない限り、どのテストでも同じ答え
const fake = (fails: string[], outputs: Record<string, string | string[]> = {}) =>
  fakeShell(fails, {
    "git branch --show-current": "fix",
    "git rev-parse --show-toplevel": "/work/fix",
    [MARK]: "true",
    [REPORTED]: CI,
    "gh pr checks 57 --required --json name": CI,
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
    const shell = fake([], {
      [`gh pr create --base main --head fix --title 題 --body-file body.md`]: URL,
    });
    expect(openPullRequest(shell, "main", "body.md", "題")).toEqual({ number: "42", url: URL });
    expect(shell.ran.slice(-2)).toEqual([
      "git push -q origin fix",
      "gh pr create --base main --head fix --title 題 --body-file body.md",
    ]);
  });

  it("開いた PR がなく、題もなければ、push せずに止める", () => {
    const shell = fake([]);
    expect(() => openPullRequest(shell, "main", "body.md")).toThrow("needs a title");
    expect(shell.ran.some((line) => line.startsWith("git push"))).toBe(false);
  });

  it("開いた PR があれば、上書きを確かめて push し、本文と題を書き換える", () => {
    const shell = fake([], {
      [LIST]: "42",
      "gh pr view 42 --json url --jq .url": URL,
    });
    expect(openPullRequest(shell, "main", "body.md", "新しい題")).toEqual({
      number: "42",
      url: URL,
    });
    expect(shell.ran).toContain("git push -q --force-with-lease origin fix");
    expect(shell.ran).toContain("gh pr edit 42 --body-file body.md --title 新しい題");
  });

  it("開いた PR があり、題がなければ、本文だけを書き換える", () => {
    const shell = fake([], { [LIST]: "42" });
    openPullRequest(shell, "main", "body.md");
    expect(shell.ran).toContain("gh pr edit 42 --body-file body.md");
  });

  it("push できなければ、PR に触らずに止める", () => {
    const shell = fake(["git push -q origin fix"]);
    expect(() => openPullRequest(shell, "main", "body.md", "題")).toThrow("git push");
    expect(shell.ran.some((line) => line.startsWith("gh pr create"))).toBe(false);
  });
});

// 間を置く代わりに、置いたことを覚える
function fakePause(ran: string[]) {
  return async () => void ran.push("(pause)");
}

describe("waitForChecks", () => {
  it("必須の checks が通れば、全部の checks を出して、通ったとする", async () => {
    const shell = fake([]);
    expect(await waitForChecks(shell, "main", "42", fakePause(shell.ran))).toEqual({
      passed: true,
      failedLogs: [],
    });
    expect(shell.ran).toEqual([REPORTED, WATCH, SHOW, expect.stringContaining(FAILED_LINKS)]);
  });

  it("main に入らない PR では、必須の checks が決まっていないため、全部の checks を待つ", async () => {
    const shell = fake([], { "gh pr checks 42 --json name": `assign\n${CI}` });
    expect((await waitForChecks(shell, "first", "42", fakePause(shell.ran))).passed).toBe(true);
    expect(shell.ran).toContain("gh pr checks 42 --watch");
    expect(shell.ran.some((line) => line.includes("--required"))).toBe(false);
  });

  it("必須の checks がまだ出ていなければ、間を置いて、出てから待つ", async () => {
    const shell = fake([REPORTED, REPORTED]);
    await waitForChecks(shell, "main", "42", fakePause(shell.ran));
    expect(shell.ran.slice(0, 6)).toEqual([
      REPORTED,
      "(pause)",
      REPORTED,
      "(pause)",
      REPORTED,
      WATCH,
    ]);
  });

  it("CI のうち出ていないものがあれば(先に終わる別の check だけのときも)、出そろうまで待たない", async () => {
    const names = "gh pr checks 42 --json name --jq .[].name";
    const shell = fake([], { [names]: ["assign", "assign\nstatic", `assign\n${CI}`] });
    await waitForChecks(shell, "first", "42", fakePause(shell.ran));
    expect(shell.ran.slice(0, 6)).toEqual([
      names,
      "(pause)",
      names,
      "(pause)",
      names,
      "gh pr checks 42 --watch",
    ]);
  });

  it("決めた回数見直しても必須の checks が出なければ(CI が動いていない)、止める", async () => {
    const shell = fake(Array<string>(CHECKS_START_TRIES).fill(REPORTED));
    await expect(waitForChecks(shell, "main", "42", fakePause(shell.ran))).rejects.toThrow(
      "static and test didn't start on #42",
    );
    expect(shell.ran).not.toContain(WATCH);
  });

  it("落ちれば、落ちた job ごとにログの終わりを出す", async () => {
    const longLog = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join("\n");
    const shell = fake([WATCH, SHOW], {
      [FAILED_LINKS]: `${JOB}/111\n${JOB}/222`,
      "gh run view --job 111 --log-failed": longLog,
      "gh run view --job 222 --log-failed": "Error: boom",
    });
    const { passed, failedLogs } = await waitForChecks(shell, "main", "42", fakePause(shell.ran));
    expect(passed).toBe(false);
    expect(shell.ran).toContain(SHOW);
    expect(failedLogs).toHaveLength(2);
    // 長いログは、終わりだけ
    const first = failedLogs[0]!.split("\n");
    expect(first[0]).toBe(`=== not passed: ${JOB}/111`);
    expect(first.at(-1)).toBe("line 100");
    expect(first).not.toContain("line 1");
    expect(failedLogs[1]).toBe(`=== not passed: ${JOB}/222\nError: boom`);
  });

  it("job が取り消されれば(制限時間で止められたときも)、待つコマンドが成功しても通ったとせず、ログ全体の終わりを出す", async () => {
    const shell = fake([], {
      [FAILED_LINKS]: `${JOB}/111`,
      "gh run view --job 111 --log-failed": "",
      "gh run view --job 111 --log": "last test\nThe operation was canceled.\n",
    });
    expect(await waitForChecks(shell, "main", "42", fakePause(shell.ran))).toEqual({
      passed: false,
      failedLogs: [`=== not passed: ${JOB}/111\nlast test\nThe operation was canceled.`],
    });
  });

  it("ログを取れない job は、リンクと取れない理由を出し、残りの job のログも出す", async () => {
    const shell = fake([WATCH, "gh run view --job 111 --log"], {
      [FAILED_LINKS]: `${JOB}/111\n${JOB}/222`,
      "gh run view --job 111 --log-failed": "",
      "gh run view --job 111 --log": "log not found: 111",
      "gh run view --job 222 --log-failed": "Error: boom",
    });
    expect((await waitForChecks(shell, "main", "42", fakePause(shell.ran))).failedLogs).toEqual([
      `=== not passed: ${JOB}/111\nlog not found: 111`,
      `=== not passed: ${JOB}/222\nError: boom`,
    ]);
  });

  it("待つコマンドが失敗すれば、通らなかった checks が見つからなくても、通ったとしない", async () => {
    const shell = fake([WATCH]);
    expect(await waitForChecks(shell, "main", "42", fakePause(shell.ran))).toEqual({
      passed: false,
      failedLogs: [],
    });
  });
});

describe("main", () => {
  // ほかのテストと違う PR の番号と本文のファイル
  const CREATE = "gh pr create --base main --head fix --title 題 --body-file round.md";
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
    expect(shell.ran).toContain("gh pr checks 57 --required --watch");
    expect(console.log).toHaveBeenCalledWith(NEW_URL);
  });

  it("まだマージされていない PR のブランチから作り始めたなら、その上に載せ直し、そこへ向けて PR を作る", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const create = CREATE.replace("--base main", "--base first");
    const shell = fake([], {
      "git for-each-ref": "first",
      "gh pr list --head first": "OPEN",
      "gh pr checks 57 --json name": CI,
      "git merge-base --fork-point origin/first HEAD": "abc123",
      [create]: NEW_URL,
    });
    expect(await run(["round.md", "題"], shell)).toBe(0);
    expect(shell.ran).toContain("git rebase -q --onto origin/first abc123");
    expect(shell.ran).toContain(create);
    expect(shell.ran).toContain("gh pr checks 57 --watch");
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
    const shell = fake([], { [LIST]: "42" });
    await run(["round.md"], shell);
    expect(shell.ran.at(-1)).toBe(UNLOCK);
  });

  it("印のない worktree でも、必須の checks が通れば 0 で終わる", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await run(["round.md"], fake([UNLOCK], { [LIST]: "42" }))).toBe(0);
  });

  it("本文だけを渡せば、開いた PR の本文だけを書き換える", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: "42" });
    expect(await run(["round.md"], shell)).toBe(0);
    expect(shell.ran).toContain("gh pr edit 42 --body-file round.md");
  });

  it("必須の checks がまだ出ていなければ、渡した間を置く", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([REPORTED], { [LIST]: "42" });
    await run(["round.md"], shell);
    expect(shell.ran).toContain("(pause)");
  });

  it("必須の checks が落ちれば、印は付けたまま、落ちた job のログを出して、1 で終わる", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([WATCH, SHOW], {
      [LIST]: "42",
      [FAILED_LINKS]: `${JOB}/111`,
      "gh run view --job 111 --log-failed": "Error: boom",
    });
    expect(await run(["round.md"], shell)).toBe(1);
    expect(console.log).toHaveBeenCalledWith(`=== not passed: ${JOB}/111\nError: boom`);
    expect(shell.ran).not.toContain(UNLOCK);
  });

  it("渡した本文に、形にある節が欠けていれば、何も動かさずに、その節を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([], { [LIST]: "42" });
    expect(await run(["round.md"], shell, BODY.replace("## First", ""))).toBe(1);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(`isn't filled in under "## First"`),
    );
  });

  it("本文のファイルを読めなければ、何も動かさずに、理由を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([], { [LIST]: "42" });
    expect(await run(["gone.md"], shell)).toBe(1);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith("no such file: gone.md");
  });

  it("載せ直してから push する", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([], { [LIST]: "42" });
    await run(["round.md"], shell);
    expect(shell.ran.indexOf(REBASE)).toBeLessThan(
      shell.ran.indexOf("git push -q --force-with-lease origin fix"),
    );
  });

  it("載せ直した後の確かめが落ちれば、push せずに 1 で終わる", async () => {
    const shell = fake(["npm run -s lint"], { [LIST]: "42" });
    expect(await run(["round.md"], shell)).toBe(1);
    expect(shell.ran.some((line) => line.startsWith("git push"))).toBe(false);
  });

  it("載せ直しがぶつかれば、push せずに、ぶつかったファイルを出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([REBASE], { [LIST]: "42", [CONFLICTS]: "src/App.svelte" });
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
