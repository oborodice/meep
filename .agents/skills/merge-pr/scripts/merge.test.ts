import { beforeEach, describe, expect, it, vi } from "vitest";
import { check, fakePause, listed, PASSED } from "../../../../scripts/test/checks.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { main } from "./merge.ts";

const APPROVED = "a".repeat(40);
const REBASED = "b".repeat(40);
const API = "gh api repos/{owner}/{repo}/";
const PR = `${API}pulls/42 `;
const COMMITS = `${API}compare/main...${APPROVED}?per_page=100 --paginate`;
const MERGE = `${API}pulls/42/merge -X PUT -f merge_method=merge -f sha=`;
const FETCH_MAIN = "git fetch -q origin refs/heads/main";
const MAIN_COMMIT = "git rev-parse origin/main";
const STACKED = `${API}pulls?state=open&per_page=100 --paginate --jq .[] | select(.base.ref == "fix")`;
const UPDATE = "git -C /repo merge -q --ff-only origin/main";
const PUSH = "git push";

const checksOf = (commit: string) => `${API}commits/${commit}/check-runs`;
const contains = (main: string, head: string) => `git merge-base --is-ancestor ${main} ${head}`;

const pullRequest = {
  title: "Fix a",
  body: "Part of #7",
  state: "open",
  merged: false,
  draft: false,
  author: "alice",
  base: "main",
  repository: "owner/repo",
  branch: "fix",
  isFromHere: true,
  head: APPROVED,
};
const commit = {
  sha: APPROVED,
  login: "alice",
  name: "Alice",
  email: "alice@example.com",
  message: "Fix a",
};
const byBob = { ...commit, login: null, name: "Bob", email: "bob@example.com" };
const FAILED = listed(check(1, "static"), check(2, "test", "failure"));

const OUTPUTS: Record<string, string | string[]> = {
  [PR]: JSON.stringify(pullRequest),
  [COMMITS]: JSON.stringify(commit),
  [MAIN_COMMIT]: "main1",
  [checksOf("main1")]: PASSED,
  [checksOf(APPROVED)]: PASSED,
  [checksOf(REBASED)]: PASSED,
  "git rev-parse --show-toplevel": "/worktree",
  "git rev-parse HEAD": REBASED,
  "git rev-parse --path-format=absolute --git-common-dir": "/repo/.git",
  "git -C /repo branch --show-current": "main",
};

async function merge({
  fails = [],
  outputs = {},
  args = [],
}: {
  fails?: string[];
  outputs?: Record<string, string | string[]>;
  args?: string[];
} = {}) {
  const shell = fakeShell(fails, { ...OUTPUTS, ...outputs });
  const code = await main([...args, "42", APPROVED], shell, fakePause(shell.ran), () => "/tmp/x");
  const merged = shell.ran.find((line) => line.startsWith(MERGE));
  return { code, ran: shell.ran, merged: merged?.slice(MERGE.length, MERGE.length + 40) };
}
const withPullRequest = (changed: Partial<typeof pullRequest>) => ({
  outputs: { [PR]: JSON.stringify({ ...pullRequest, ...changed }) },
});
const withCommits = (...commits: object[]) => ({ outputs: { [COMMITS]: listed(...commits) } });

describe("main", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("main も PR も CI を通り、PR が今の main を含めば、そのまま、確かめたコミットでだけマージする", async () => {
    const { code, ran, merged } = await merge();
    expect(code).toBe(0);
    expect(merged).toBe(APPROVED);
    expect(ran.filter((line) => line.startsWith(PUSH))).toEqual([]);
    expect(console.log).toHaveBeenCalledWith(`Merged #42 Fix a at ${APPROVED}`);
  });

  describe("マージせずに止まる", () => {
    it.each([
      [{ merged: true, state: "closed" }, "the pull request is merged already"],
      [{ state: "closed" }, "the pull request is closed"],
      [{ draft: true }, "the pull request is a draft"],
      [{ base: "other" }, "the pull request goes into other, not main"],
      [{ head: REBASED }, `the head is ${REBASED}, not the approved ${APPROVED}`],
      [{ title: "Fix #8" }, "the merge would also close #8"],
      [{ body: "Closes #7\n\nCloses #8" }, "the merge would also close #7, #8"],
    ])("PR が %j", async (changed, reason) => {
      const { code, merged } = await merge(withPullRequest(changed));
      expect([code, merged]).toEqual([1, undefined]);
      expect(console.error).toHaveBeenCalledWith(reason);
    });

    it("PR を開いた人のものでないコミットがある", async () => {
      const { code, merged } = await merge(withCommits(commit, byBob));
      expect([code, merged]).toEqual([1, undefined]);
      expect(console.error).toHaveBeenCalledWith(
        "these commits aren't by alice:\naaaaaaa Bob <bob@example.com>",
      );
    });

    it("コミットの文が issue を閉じる", async () => {
      const { code, merged } = await merge(
        withCommits({ ...commit, message: "Fix a\n\nCloses #8" }),
      );
      expect([code, merged]).toEqual([1, undefined]);
      expect(console.error).toHaveBeenCalledWith("the merge would also close #8");
    });

    it("main の CI が落ちた", async () => {
      const { code, merged } = await merge({ outputs: { [checksOf("main1")]: FAILED } });
      expect([code, merged]).toEqual([1, undefined]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("CI didn't pass on main:\nsuccess\tstatic"),
      );
    });

    it("PR の CI が落ちた", async () => {
      const { code, merged } = await merge({ outputs: { [checksOf(APPROVED)]: FAILED } });
      expect([code, merged]).toEqual([1, undefined]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("CI didn't pass on fix:\nsuccess\tstatic"),
      );
    });

    it("main が進んでいて、フォークからの PR", async () => {
      const { code, ran, merged } = await merge({
        ...withPullRequest({ isFromHere: false }),
        fails: [contains("main1", APPROVED)],
      });
      expect([code, merged]).toEqual([1, undefined]);
      expect(ran.filter((line) => line.startsWith(PUSH))).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        "main has moved, and only the fork's owner can rebase fix",
      );
    });

    it("GitHub がマージを断った", async () => {
      const refused = `${MERGE}${APPROVED} --jq .html_url`;
      const { code, ran } = await merge({
        fails: [refused],
        outputs: { [MERGE]: "Head branch was modified" },
      });
      expect(code).toBe(1);
      expect(ran.at(-1)).toBe(refused);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("Head branch was modified"),
      );
    });
  });

  it("--closes の issue は、閉じてよい", async () => {
    const closing = withPullRequest({ body: "Closes #7\n\nCloses #8" });
    expect((await merge({ ...closing, args: ["--closes", "7", "--closes", "8"] })).code).toBe(0);
    expect((await merge({ ...closing, args: ["--closes", "7"] })).code).toBe(1);
  });

  it("--author の人のコミットは、あってよい", async () => {
    const byBoth = withCommits(commit, byBob);
    expect((await merge({ ...byBoth, args: ["--author", "bob@example.com"] })).code).toBe(0);
  });

  it("本文のない PR もマージする", async () => {
    const { code } = await merge({
      outputs: { [PR]: JSON.stringify({ ...pullRequest, body: null }) },
    });
    expect(code).toBe(0);
  });

  it("--skip-main-ci なら、main の CI を見ない", async () => {
    const { code, ran } = await merge({
      outputs: { [checksOf("main1")]: FAILED },
      args: ["--skip-main-ci"],
    });
    expect(code).toBe(0);
    expect(ran.filter((line) => line.startsWith(checksOf("main1")))).toEqual([]);
  });

  it("main が進んでいたら、載せ直したコミットの CI を待ち、それをマージする", async () => {
    const { code, ran, merged } = await merge({ fails: [contains("main1", APPROVED)] });
    expect([code, merged]).toEqual([0, REBASED]);
    const fetched = ran.indexOf("git fetch -q origin pull/42/head");
    expect(fetched).toBeGreaterThan(-1);
    expect(fetched).toBeLessThan(ran.indexOf("(/tmp/x) git rebase -q origin/main"));
    const pushed = ran.findIndex((line) => line.startsWith(PUSH));
    const awaited = ran.findIndex((line) => line.startsWith(checksOf(REBASED)));
    expect(pushed).toBeGreaterThan(-1);
    expect(awaited).toBeGreaterThan(pushed);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining(`give ${REBASED} as the approved commit`),
    );
  });

  it("CI を待つ間に main が進んだら、新しい main で確かめ直してからマージする", async () => {
    const { code, ran, merged } = await merge({
      outputs: { [MAIN_COMMIT]: ["main1", "main2", "main2", "main2"], [checksOf("main2")]: PASSED },
      fails: [contains("main2", APPROVED)],
    });
    expect([code, merged]).toEqual([0, REBASED]);
    expect(ran.some((line) => line.startsWith(checksOf("main2")))).toBe(true);
  });

  describe("マージの後", () => {
    const COMMON_DIR = "git -C /repo branch --show-current";

    it.each(["main", ""])("元の checkout が %j なら、新しい main に進める", async (branch) => {
      const { ran } = await merge({ outputs: { [COMMON_DIR]: branch } });
      const merged = ran.findIndex((line) => line.startsWith(MERGE));
      expect(ran.indexOf(FETCH_MAIN, merged)).toBeGreaterThan(merged);
      expect(ran.indexOf(UPDATE)).toBeGreaterThan(merged);
    });

    it("元の checkout がほかのブランチなら、触らずに、そう出す", async () => {
      const { ran } = await merge({ outputs: { [COMMON_DIR]: "work" } });
      expect(ran).not.toContain(UPDATE);
      expect(console.log).toHaveBeenCalledWith("/repo is on work and was left as it is");
    });

    it("このブランチの上に積んだ PR を、マージの前に読み、後に挙げる", async () => {
      const { ran } = await merge({ outputs: { [STACKED]: '{"number":43,"title":"Add b"}' } });
      const read = ran.findIndex((line) => line.startsWith(STACKED));
      expect(read).toBeGreaterThan(-1);
      expect(read).toBeLessThan(ran.findIndex((line) => line.startsWith(MERGE)));
      expect(console.log).toHaveBeenCalledWith("Built on this one: #43 Add b");
    });

    it("フォークからの PR では、同じ名前のブランチに積んだ PR を挙げない", async () => {
      const { code, ran } = await merge(withPullRequest({ isFromHere: false }));
      expect(code).toBe(0);
      expect(ran.filter((line) => line.startsWith(STACKED))).toEqual([]);
    });

    it("checkout を進められなくても、わけを出し、ぶつかる PR を調べて、0 で終わる", async () => {
      const { code } = await merge({ fails: [UPDATE] });
      expect(code).toBe(0);
      expect(console.error).toHaveBeenCalledWith(`failed: ${UPDATE}`);
      expect(console.log).toHaveBeenCalledWith("No open pull request conflicts with origin/main.");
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
    expect(await main(args, shell, fakePause(shell.ran))).toBe(2);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: "));
  });
});
