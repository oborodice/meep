import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { check, CI, fakePause, listed, PASSED } from "../../working-rules/scripts/test/checks.ts";
import { GITHUB_TIME_LIMIT_MS } from "../../working-rules/scripts/github-list.ts";
import { CHECKS_START_TRIES } from "../../working-rules/scripts/wait-for-checks.ts";
import { main } from "./merge.ts";

const APPROVED = "a".repeat(40);
const REBASED = "b".repeat(40);
const API = "gh api repos/{owner}/{repo}/";
const PR =
  `${API}pulls/42 --jq {number, title, body, state, merged, draft, base: .base.ref, ` +
  "defaultBranch: .base.repo.default_branch, branch: .head.ref, " +
  "isFromHere: (.head.repo.id == .base.repo.id), head: .head.sha, mergeCommit: .merge_commit_sha}";
const MERGE = `${API}pulls/42/merge -X PUT -f merge_method=merge -f sha=`;
const MESSAGES = `git log --format=%B origin/main..${APPROVED}`;
const BASE_COMMIT = "git rev-parse origin/main";
const TREES = "git log --no-show-signature --format=%T start..";
const PUSH = "git push";
const STACKED = `${API}pulls?state=open&per_page=100 --paginate --jq .[] | select(.base.ref == "fix")`;
const CHECKOUT = "git branch --show-current";
const UPDATE = "(/repo) git merge -q --ff-only origin/main";

// main1 を main に入れた人を聞く
const PUSHED_BY =
  `${API}activity -X GET -f ref=refs/heads/main ` +
  '--jq first(.[] | select(.after == "main1") | .actor.login)';
const BY_WORKFLOW = { [PUSHED_BY]: "github-actions[bot]" };
const BY_PERSON = { [PUSHED_BY]: "maintainer" };

const checksOf = (commit: string) => `${API}commits/${commit}/check-runs`;
const contains = (base: string, head: string) => `git merge-base --is-ancestor ${base} ${head}`;
const FAILED = listed(check(1, "static"), check(2, "test", "failure"));

const open = {
  number: 42,
  title: "Fix a",
  body: "Part of #7" as string | null,
  state: "open",
  merged: false,
  draft: false,
  base: "main",
  defaultBranch: "main",
  branch: "fix",
  isFromHere: true,
  head: APPROVED,
  mergeCommit: "trial",
};
type Changes = Partial<typeof open>;
const merged = { state: "closed", merged: true, mergeCommit: "merge1" };
const answer = (changes: Changes) => JSON.stringify({ ...open, ...changes });
// 初めと、載せ直すごとと、マージの直前と、マージの後に読まれる
const reads = (
  changes: Changes,
  before: Changes = changes,
  after: Changes = merged,
  moves = 0,
) => ({
  [PR]: [
    ...Array.from({ length: moves + 1 }, () => answer(changes)),
    answer(before),
    answer({ ...changes, ...after }),
  ],
});

const OUTPUTS: Record<string, string | string[]> = {
  ...reads({}),
  [MESSAGES]: "Fix a",
  [BASE_COMMIT]: "main1",
  [checksOf("main1")]: PASSED,
  [checksOf("main2")]: PASSED,
  [checksOf(APPROVED)]: PASSED,
  [checksOf(REBASED)]: PASSED,
  "git rev-parse --show-toplevel": "/worktree",
  "git rev-parse HEAD": REBASED,
  "git rev-parse --path-format=absolute --git-common-dir": "/repo/.git",
  [`git merge-base origin/main ${REBASED}`]: "start",
  [CHECKOUT]: "main",
};

async function run(
  outputs: Record<string, string | string[]> = {},
  fails: string[] = [],
  ...args: string[]
) {
  const shell = fakeShell(fails, { ...OUTPUTS, ...outputs });
  const code = await main(
    [...args, "42", APPROVED],
    shell,
    fakePause(shell.ran),
    () => CI,
    () => "/tmp/x",
  );
  const sent = shell.ran.filter((line) => line.startsWith(MERGE));
  const last = vi.mocked(console.log).mock.lastCall?.[0];
  return {
    code,
    ran: shell.ran,
    last,
    sent: sent.map((line) => line.slice(MERGE.length).split(" ")[0]),
  };
}
const pushes = (ran: string[]) => ran.filter((line) => line.startsWith(PUSH));

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const DONE = "Merged: #42 as merge1";

it("base も PR も CI を通り、PR が今の base を含めば、承認されたコミットでだけマージする", async () => {
  const { code, ran, last, sent } = await run();
  expect([code, last, sent]).toEqual([0, DONE, [APPROVED]]);
  expect(pushes(ran)).toEqual([]);
});

describe("マージせずに、わけを最後の行に出して、1 で終わる", () => {
  it.each<[Changes, string]>([
    [{ state: "closed" }, "the pull request is closed"],
    [{ draft: true }, "the pull request is a draft"],
    [{ base: "other" }, "the pull request goes into other, not main"],
    [{ title: "Fix #8" }, "the merge closes #8, but --closes names none"],
    [{ body: "Closes #7\n\nCloses #8" }, "the merge closes #7, #8, but --closes names none"],
  ])("PR が %j", async (changes, reason) => {
    const { code, last, sent } = await run(reads(changes));
    expect([code, sent]).toEqual([1, []]);
    expect(last).toContain(`Not merged: #42: ${reason}`);
  });

  it.each<[Changes, string]>([
    [{ base: "other" }, "the pull request goes into other, not main"],
    [{ body: "Closes #8" }, "the merge closes #8, but --closes names none"],
  ])("CI を待つ間に、PR が %j になった", async (changes, reason) => {
    const { code, last, sent } = await run(reads({}, changes));
    expect([code, sent]).toEqual([1, []]);
    expect(last).toContain(`Not merged: #42: ${reason}`);
  });

  it("コミットの文が issue を閉じる。CI を待つ前に止まる", async () => {
    const { code, ran, last } = await run({ [MESSAGES]: "Fix a\n\nCloses #8" });
    expect(code).toBe(1);
    expect(last).toContain("the merge closes #8");
    expect(ran.filter((line) => line.includes("check-runs"))).toEqual([]);
  });

  it("--closes の issue を、閉じない", async () => {
    const { code, last, sent } = await run({}, [], "--closes", "8");
    expect([code, sent]).toEqual([1, []]);
    expect(last).toContain("the merge closes none, but --closes names #8");
  });

  it("先頭が、承認されたコミットでも、それを載せ直しただけのものでもない", async () => {
    const { code, last, sent } = await run({
      ...reads({ head: REBASED }),
      [`${TREES}${REBASED}`]: ["tree1", "tree2"],
    });
    expect([code, sent]).toEqual([1, []]);
    expect(last).toContain(`the head is ${REBASED}, not the approved ${APPROVED}`);
  });

  it.each([
    ["main1", "main"],
    [APPROVED, "fix"],
  ])("%s(%s)の CI が落ちた", async (commit, name) => {
    const { code, last, sent } = await run({ [checksOf(commit)]: FAILED });
    expect([code, sent]).toEqual([1, []]);
    expect(last).toBe(`Not merged: #42: CI didn't pass on ${name} (${commit})`);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("failure\ttest"));
  });

  it("base が進んでいて、フォークからの PR", async () => {
    const { code, ran, last } = await run(reads({ isFromHere: false }), [
      contains("main1", APPROVED),
    ]);
    expect([code, pushes(ran)]).toEqual([1, []]);
    expect(last).toContain("only the owner of the fork can rebase fix");
  });

  it("載せ直すとぶつかる", async () => {
    const { code, ran, last, sent } = await run({}, [
      contains("main1", APPROVED),
      "git rebase -q --no-update-refs origin/main",
    ]);
    expect([code, sent, pushes(ran)]).toEqual([1, [], []]);
    expect(last).toBe(
      `Not merged: #42: ${APPROVED} has to be rebased onto origin/main by hand, and nothing was pushed:`,
    );
  });

  it.each([405, 409])("GitHub が %i でマージを断った", async (status) => {
    const { code, last } = await run(
      { ...reads({}, {}, {}), [MERGE]: `refused\n(HTTP ${status})` },
      [`${MERGE}${APPROVED} --jq .html_url`],
    );
    expect(code).toBe(1);
    expect(last).toContain("Not merged: #42: GitHub didn't take");
    expect(console.error).toHaveBeenCalledWith(`refused\n(HTTP ${status})`);
  });

  it("GitHub が受け取ったのに、まだマージが見えないときは、されていないとは言わない", async () => {
    const { code, last } = await run(reads({}, {}, {}));
    expect([code, last]).toEqual([
      1,
      "Unknown, run this again: #42: GitHub took the merge, but doesn't show it yet",
    ]);
  });
});

it("マージの答えが届かなくても、GitHub でマージされていれば、0 で終わる", async () => {
  const { code, last } = await run({}, [`${MERGE}${APPROVED} --jq .html_url`]);
  expect([code, last]).toEqual([0, DONE]);
});

it("マージを頼んだ後、GitHub を読めなければ、されていないとは言わない", async () => {
  const shell = fakeShell([], OUTPUTS);
  const read: typeof shell.read = (command, args, cwd) => {
    if (shell.ran.some((line) => line.startsWith(MERGE))) throw new Error("no connection");
    return shell.read(command, args, cwd);
  };
  const code = await main(["42", APPROVED], { ...shell, read }, fakePause(shell.ran), () => CI);
  expect(code).toBe(1);
  expect(console.log).toHaveBeenLastCalledWith("Unknown, run this again: #42: no connection");
});

it("--closes の issue と、閉じるものが同じなら、順によらずマージする", async () => {
  const closing = reads({ body: "Closes #7\n\nCloses #12" });
  expect((await run(closing, [], "--closes", "12", "--closes", "7")).code).toBe(0);
  expect((await run(closing, [], "--closes", "7")).code).toBe(1);
});

it("本文のない PR もマージする", async () => {
  expect((await run(reads({ body: null }))).code).toBe(0);
});

it("--skip-base-ci なら、base の CI を見ない。PR の CI は見る", async () => {
  const { code, ran } = await run({ [checksOf("main1")]: FAILED }, [], "--skip-base-ci");
  expect(code).toBe(0);
  expect(ran.filter((line) => line.startsWith(checksOf("main1")))).toEqual([]);
  expect((await run({ [checksOf(APPROVED)]: FAILED }, [], "--skip-base-ci")).code).toBe(1);
});

describe("base の先頭のコミットで、CI が", () => {
  const ASKED = `${checksOf("main1")}?per_page=100 --paginate --jq .check_runs[] | {id, name, status, conclusion, url: .html_url}`;
  const GOES_ON = "No CI began on main (main1): the pull request's own CI on top of it decides";
  const NONE = { [checksOf("main1")]: "" };
  const looks = (ran: string[]) => ran.filter((line) => line === ASKED).length;

  it.each([
    ["ワークフローがマージしたものなら、3回見るだけで", BY_WORKFLOW, 3],
    [
      "人がマージしたものなら、始まるのが遅いだけでないとわかるまで見て",
      BY_PERSON,
      CHECKS_START_TRIES,
    ],
    ["誰がマージしたかが GitHub にまだ出ていなければ、同じだけ見て", {}, CHECKS_START_TRIES],
  ])("始まっていなければ、%s、そう言い、PR の CI を待ってマージする", async (_, by, tries) => {
    const { code, ran, sent } = await run({ ...NONE, ...by });
    expect([code, sent, looks(ran)]).toEqual([0, [APPROVED], tries]);
    expect(console.log).toHaveBeenCalledWith(GOES_ON);
    const awaited = ran.findIndex((line) => line.startsWith(checksOf(APPROVED)));
    expect(awaited).toBeGreaterThan(ran.lastIndexOf(ASKED));
    expect(awaited).toBeLessThan(ran.findIndex((line) => line.startsWith(MERGE)));
  });

  it("始まっていなくても、PR の CI が落ちれば、マージしない", async () => {
    const { code, last, sent } = await run({
      ...NONE,
      ...BY_WORKFLOW,
      [checksOf(APPROVED)]: FAILED,
    });
    expect([code, sent]).toEqual([1, []]);
    expect(last).toBe(`Not merged: #42: CI didn't pass on fix (${APPROVED})`);
  });

  it("まだ始まっていないだけなら、始まるのを待ち、その結果で決める", async () => {
    const late = [...Array<string>(CHECKS_START_TRIES - 1).fill(""), FAILED];
    const { code, last, sent } = await run({ ...BY_PERSON, [checksOf("main1")]: late });
    expect([code, sent]).toEqual([1, []]);
    expect(last).toBe("Not merged: #42: CI didn't pass on main (main1)");
  });

  it("ワークフローがマージしたものでも、ほかの所で動いて落ちていれば、マージしない", async () => {
    const { code, last, sent } = await run({ ...BY_WORKFLOW, [checksOf("main1")]: FAILED });
    expect([code, sent]).toEqual([1, []]);
    expect(last).toBe("Not merged: #42: CI didn't pass on main (main1)");
  });

  it("読めなければ、始まっていないとはせず、マージしない", async () => {
    const unread = Array<string>(CHECKS_START_TRIES).fill(ASKED);
    const { code, last, sent } = await run({ ...NONE, ...BY_WORKFLOW }, unread);
    expect([code, sent]).toEqual([1, []]);
    expect(last).toContain("Not merged: #42: the checks static and test on main1 weren't seen");
  });

  it("誰がマージしたかは、答えを待つ上限を付けて読む", async () => {
    const shell = fakeShell([], OUTPUTS);
    const read = vi.spyOn(shell, "read");
    await main(["42", APPROVED], shell, fakePause(shell.ran), () => CI);
    const asked = read.mock.calls.filter(([, args]) => args.join(" ").includes("/activity "));
    expect(asked.map((call) => call[3])).toEqual([GITHUB_TIME_LIMIT_MS]);
  });

  it("始まっていなくても、誰がマージしたかを読めなければ、わけを出して、遅いだけでないとわかるまで見る", async () => {
    const { code, ran } = await run({ ...NONE, ...BY_WORKFLOW }, [PUSHED_BY]);
    expect([code, looks(ran)]).toEqual([0, CHECKS_START_TRIES]);
    expect(console.error).toHaveBeenCalledWith(`failed: ${PUSHED_BY}`);
  });
});

it("初めに GitHub を読めなければ、されていないとは言わない", async () => {
  const { code, last } = await run({ [PR]: "" });
  expect(code).toBe(1);
  expect(last).toContain("Unknown, run this again: #42: ");
});

it("ほかの誰かが別のコミットをマージしていたら、マージできたとは言わない", async () => {
  const { code, last } = await run(reads({}, {}, { ...merged, head: REBASED }));
  expect([code, last]).toEqual([
    1,
    `Unknown, run this again: #42: it was merged at ${REBASED}, not at ${APPROVED}`,
  ]);
});

describe("base が進んでいたら", () => {
  const LEASE = `${PUSH} -q --force-with-lease=refs/heads/fix:${APPROVED} origin ${REBASED}:refs/heads/fix`;

  const rebased = reads({}, {}, { ...merged, head: REBASED }, 1);

  it("載せ直し、承認されたコミットからだけ push し、その CI を待って、それをマージする", async () => {
    const { code, ran, last, sent } = await run(rebased, [contains("main1", APPROVED)]);
    expect([code, last, sent]).toEqual([0, DONE, [REBASED]]);
    expect(pushes(ran)).toEqual([LEASE]);
    const awaited = ran.findIndex((line) => line.startsWith(checksOf(REBASED)));
    expect(awaited).toBeGreaterThan(ran.indexOf(LEASE));
    expect(awaited).toBeLessThan(ran.findIndex((line) => line.startsWith(MERGE)));
  });

  it("push を断られたら(ほかの誰かが先に push した)、マージしない", async () => {
    const { code, sent } = await run({}, [contains("main1", APPROVED), LEASE]);
    expect([code, sent]).toEqual([1, []]);
  });

  it("載せ直した後の CI が落ちたら、マージしない", async () => {
    const { code, sent } = await run({ [checksOf(REBASED)]: FAILED }, [
      contains("main1", APPROVED),
    ]);
    expect([code, sent]).toEqual([1, []]);
  });

  // 取り寄せて初めて、進んだのが見える GitHub。bases は、取り寄せるごとの origin/main
  async function runWhileMoving(bases: string[], outputs: typeof OUTPUTS, fails: string[]) {
    const shell = fakeShell(fails, { ...OUTPUTS, ...outputs });
    const FETCH = "git fetch -q origin refs/heads/main";
    const read: typeof shell.read = (command, args, cwd) => {
      const output = shell.read(command, args, cwd);
      const fetched = shell.ran.filter((line) => line === FETCH).length;
      return [command, ...args].join(" ") === BASE_COMMIT
        ? (bases[fetched - 1] ?? bases.at(-1) ?? "")
        : output;
    };
    const code = await main(
      ["42", APPROVED],
      { ...shell, read },
      fakePause(shell.ran),
      () => CI,
      () => "/tmp/x",
    );
    return { code, ran: shell.ran };
  }

  it("CI を待つ間に進んだときも、新しい base の CI から確かめ直す", async () => {
    const { code, ran } = await runWhileMoving(["main1", "main2"], rebased, [
      contains("main2", APPROVED),
    ]);
    expect(code).toBe(0);
    expect(pushes(ran)).toEqual([LEASE]);
    expect(ran.some((line) => line.startsWith(checksOf("main2")))).toBe(true);
  });

  it("base の CI を待つ間に進み、その CI が取り消されても、新しい base で確かめ直す", async () => {
    const { code, ran } = await runWhileMoving(
      ["main1", "main2"],
      { [checksOf("main1")]: listed(check(1, "static"), check(2, "test", "cancelled")) },
      [],
    );
    expect(code).toBe(0);
    expect(ran.some((line) => line.startsWith(checksOf("main2")))).toBe(true);
  });

  it("その間にほかの誰かがマージしていたら、push しない", async () => {
    const { code, ran, last } = await run({ [PR]: [answer({}), answer(merged)] }, [
      contains("main1", APPROVED),
    ]);
    expect([code, pushes(ran)]).toEqual([1, []]);
    expect(last).toBe("Unknown, run this again: #42: someone else merged it in the meantime");
  });

  it("載せ直した後にまた進んだら、載せ直したものを、そこからだけ、もう1度載せ直す", async () => {
    const AGAIN = "c".repeat(40);
    const { code, ran } = await runWhileMoving(
      ["main1", "main2"],
      {
        ...reads({}, {}, { ...merged, head: AGAIN }, 2),
        [MESSAGES.replace(APPROVED, AGAIN)]: "Fix a",
        "git rev-parse HEAD": [REBASED, AGAIN],
        [checksOf(AGAIN)]: PASSED,
      },
      [contains("main1", APPROVED), contains("main2", REBASED)],
    );
    expect(code).toBe(0);
    expect(pushes(ran)).toEqual([
      LEASE,
      LEASE.replace(APPROVED, REBASED).replace(
        `${REBASED}:refs/heads/fix`,
        `${AGAIN}:refs/heads/fix`,
      ),
    ]);
    expect(ran.some((line) => line.startsWith(checksOf("main2")))).toBe(true);
  });
});

it("マージの直前に、止める合図(Ctrl-C)を受け取れる", async () => {
  const shell = fakeShell([], OUTPUTS);
  const read: typeof shell.read = (command, args, cwd) => {
    if (args.some((arg) => arg.startsWith("repos/{owner}/{repo}/pulls?"))) {
      setImmediate(() => shell.ran.push("(signal)"));
    }
    return shell.read(command, args, cwd);
  };
  await main(["42", APPROVED], { ...shell, read }, fakePause(shell.ran), () => CI);
  const signal = shell.ran.indexOf("(signal)");
  expect(signal).toBeGreaterThan(-1);
  expect(signal).toBeLessThan(shell.ran.findIndex((line) => line.startsWith(MERGE)));
});

it("マージの答えが届かず、GitHub にもまだ見えなければ、されていないとは言わない", async () => {
  const { code, last } = await run(
    { ...reads({}, {}, {}), [MERGE]: "gh: Bad Gateway (HTTP 502)" },
    [`${MERGE}${APPROVED} --jq .html_url`],
  );
  expect(code).toBe(1);
  expect(last).toContain("Unknown, run this again: #42: GitHub didn't take");
});

describe("止まった後に、同じ引数で動かし直すと", () => {
  it("前の回が載せ直して push したものなら、push し直さずに、それをマージする", async () => {
    const { code, ran, sent } = await run(reads({ head: REBASED }));
    expect([code, sent]).toEqual([0, [REBASED]]);
    expect(pushes(ran)).toEqual([]);
  });

  it.each([
    ["手元にあれば、頼まない(origin にないことがある)", [], ""],
    [
      "手元になければ、origin から取り寄せる",
      [`git cat-file -e ${APPROVED}^{commit}`],
      ` ${APPROVED}`,
    ],
  ])("承認されたコミットは、%s", async (_, fails, fetched) => {
    const { ran } = await run(reads({ head: REBASED }), fails);
    expect(ran).toContain(`git fetch -q origin refs/heads/main ${REBASED}${fetched}`);
  });

  it("もうマージされていれば、中身をマージの前の base で確かめ、マージの後のことだけをする", async () => {
    const { code, ran, last, sent } = await run({
      ...reads({ ...merged, head: REBASED }),
      [`git merge-base merge1^1 ${REBASED}`]: "start",
      [STACKED]: '{"number":43,"title":"Add b"}',
    });
    expect(console.log).toHaveBeenCalledWith("Stacked on this one: #43 Add b");
    expect([code, last, sent]).toEqual([0, DONE, []]);
    expect(ran).toContain(`git merge-base merge1^1 ${REBASED}`);
    expect(ran).toContain(`${TREES}${REBASED}`);
    expect(ran).toContain(UPDATE);
  });
});

it("承認されたものでないコミットがもうマージされていれば、わけを添えて、そう言う", async () => {
  const { code, last } = await run(
    {
      ...reads({ ...merged, head: REBASED }),
      [`git merge-base merge1^1 ${REBASED}`]: "start",
    },
    ["git rebase -q --no-update-refs start"],
  );
  expect(code).toBe(1);
  expect(last).toContain("Merged, but not confirmed as what was approved: #42: the head is");
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("by hand"));
});

describe("マージの後", () => {
  it("元の checkout が base なら、そこで新しい base に進める", async () => {
    const { ran } = await run();
    const at = ran.findIndex((line) => line.startsWith(MERGE));
    expect(ran.indexOf("git fetch -q origin refs/heads/main", at)).toBeGreaterThan(at);
    expect(ran.indexOf(UPDATE)).toBeGreaterThan(at);
    expect(ran).toContain(`(/repo) ${CHECKOUT}`);
  });

  it.each(["work", ""])("元の checkout が %j なら、ブランチだけを進める", async (branch) => {
    const { ran } = await run({ [CHECKOUT]: branch });
    expect(ran).not.toContain(UPDATE);
    expect(ran).toContain("(/repo) git fetch -q origin main:main");
  });

  it("進められなくても、git のわけを出し、マージできたとして終わる", async () => {
    const refused = { [UPDATE.replace("(/repo) ", "")]: "Your local changes would be overwritten" };
    const { code, last } = await run(refused, [UPDATE.replace("(/repo) ", "")]);
    expect([code, last]).toEqual([0, DONE]);
    expect(console.log).toHaveBeenCalledWith(
      "The local main stays:\nYour local changes would be overwritten",
    );
  });

  it("元の checkout を調べられなくても、ぶつかる PR を挙げて、マージできたとして終わる", async () => {
    const { code, last } = await run({}, [CHECKOUT]);
    expect([code, last]).toEqual([0, DONE]);
    expect(console.error).toHaveBeenCalledWith(`failed: ${CHECKOUT}`);
    expect(console.log).toHaveBeenCalledWith("No open pull request conflicts with origin/main.");
  });

  it("このブランチに積んだ PR を、CI を待った後、マージの前に挙げる", async () => {
    const { ran } = await run({ [STACKED]: '{"number":43,"title":"Add b"}' });
    const read = ran.findIndex((line) => line.startsWith(STACKED));
    expect(read).toBeGreaterThan(ran.findLastIndex((line) => line.startsWith(checksOf(APPROVED))));
    expect(read).toBeLessThan(ran.findIndex((line) => line.startsWith(MERGE)));
    expect(console.log).toHaveBeenCalledWith("Stacked on this one: #43 Add b");
  });

  it("積んだ PR を挙げられなくても、わけを出してマージする", async () => {
    const shell = fakeShell([], OUTPUTS);
    const read: typeof shell.read = (command, args, cwd) => {
      if (args.some((arg) => arg.includes(".base.ref =="))) throw new Error("no list");
      return shell.read(command, args, cwd);
    };
    expect(await main(["42", APPROVED], { ...shell, read }, fakePause(shell.ran), () => CI)).toBe(
      0,
    );
    expect(console.error).toHaveBeenCalledWith("no list");
  });

  it("フォークからの PR では、同じ名前のブランチに積んだ PR を挙げない", async () => {
    const { code, ran } = await run(reads({ isFromHere: false }));
    expect(code).toBe(0);
    expect(ran.filter((line) => line.startsWith(STACKED))).toEqual([]);
  });
});

it.each([
  [[]],
  [["42"]],
  [["#42", APPROVED]],
  [["42", APPROVED.slice(0, 7)]],
  [["42", APPROVED, "43"]],
  [["--closes", "#7", "42", APPROVED]],
])("引数が %j なら、何も動かさずに、使い方を出して 2 で終わる", async (args) => {
  const shell = fakeShell([]);
  expect(await main(args, shell, fakePause(shell.ran), () => CI)).toBe(2);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: "));
});

it("待つ checks のないプロジェクトでは、何も確かめていないと言って、マージする", async () => {
  const shell = fakeShell([], OUTPUTS);
  const code = await main(["42", APPROVED], shell, fakePause(shell.ran), () => []);
  expect(code).toBe(0);
  expect(vi.mocked(console.log).mock.calls.join("\n")).toContain("no check is awaited");
  expect(shell.ran.some((line) => line.includes("check-runs"))).toBe(false);
});
