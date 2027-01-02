import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { ASKING } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { PREPARE } from "../../working-rules/scripts/worktree.ts";
import { main as realMain } from "./worktrees.ts";

const NOW = new Date("2026-12-24T06:30:15Z");
const UNIQUE = "1f9c03ab";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const SECURITY = `/repo/.claude/worktrees/audit-security-20261224-063015-${UNIQUE}`;
const SYNC = `/repo/.claude/worktrees/audit-sync-20261224-063015-${UNIQUE}`;
const FETCH = "git fetch -q origin";
const make = (path: string) =>
  `git -C /repo worktree add -q --lock --reason audit ${path} --detach ${COMMIT}`;
const prepare = (path: string) => `(${path}) ${process.execPath} /repo/${PREPARE} /repo`;
const remove = (path: string) => `git worktree remove --force --force ${path}`;

const LIST = "git worktree list --porcelain";
const fake = (fails: string[] = []) =>
  fakeShell(fails, {
    "git rev-parse --path-format=absolute --git-common-dir": "/repo/.git",
    "git rev-parse --verify": COMMIT,
    [LIST]: [
      "worktree /repo\nHEAD 1\nbranch refs/heads/main",
      `worktree ${SECURITY}\nHEAD 1\ndetached\nlocked audit`,
      `worktree ${SYNC}\nHEAD 1\ndetached\nlocked audit`,
      "worktree /repo/.claude/worktrees/audit-docs\nHEAD 1\nbranch refs/heads/audit-docs\nlocked work-issue",
    ].join("\n\n"),
  });

const holdSignals = vi.fn<() => void>();

// ほかに決めない限り、どの場所にも、ファイルがある
const main = (
  args: string[],
  shell: Parameters<typeof realMain>[1],
  now: Date,
  hold: () => void,
  unique?: string,
  exists: Parameters<typeof realMain>[5] = () => true,
) => realMain(args, shell, now, hold, unique, exists);

beforeEach(() => {
  holdSignals.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("add", () => {
  it("名前ごとに、同じコミットの worktree を印を付けて作り、コミットとその出どころ、場所を出す", () => {
    const shell = fake();
    expect(main(["add", "security", "sync"], shell, NOW, holdSignals, UNIQUE)).toBe(0);
    expect(shell.ran).toEqual([
      ...ASKING,
      "git rev-parse --path-format=absolute --git-common-dir",
      FETCH,
      "git rev-parse --verify origin/main^{commit}",
      make(SECURITY),
      prepare(SECURITY),
      make(SYNC),
      prepare(SYNC),
    ]);
    expect(console.log).toHaveBeenCalledWith(
      [`${COMMIT} (origin/main)`, SECURITY, SYNC].join("\n"),
    );
  });

  it("origin の既定のブランチが main でなければ、その最新のコミットに作る", () => {
    const shell = fake();
    const attempt: typeof shell.attempt = (command, args, cwd) =>
      args[0] === "ls-remote"
        ? { succeeded: true, output: "ref: refs/heads/trunk\tHEAD\n", stopped: false }
        : shell.attempt(command, args, cwd);
    expect(main(["add", "security"], { ...shell, attempt }, NOW, holdSignals, UNIQUE)).toBe(0);
    expect(shell.ran).toContain("git rev-parse --verify origin/trunk^{commit}");
  });

  it("--at を渡せば、そのコミットに作り、渡した名前も出す", () => {
    const shell = fake();
    expect(main(["add", "--at", "v0.2.0", "check-1"], shell, NOW, holdSignals, UNIQUE)).toBe(0);
    expect(shell.ran).toContain("git rev-parse --verify v0.2.0^{commit}");
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`${COMMIT} (v0.2.0)\n`));
  });

  it("同じ秒に、同じ名前で2度呼んでも、別の場所に作る", () => {
    const shell = fake();
    main(["add", "security"], shell, NOW, holdSignals);
    main(["add", "security"], shell, NOW, holdSignals);
    const made = shell.ran.filter((command) => command.includes(" worktree add "));
    expect(made).toHaveLength(2);
    expect(made[0]).not.toBe(made[1]);
  });

  it("ほかの取り寄せと重なって失敗しても、もう1度取り寄せて作る", () => {
    const shell = fake([FETCH]);
    expect(main(["add", "security"], shell, NOW, holdSignals, UNIQUE)).toBe(0);
    expect(shell.ran).toContain(make(SECURITY));
  });

  it("2度とも取り寄せられなければ、古いコミットでは作らず、理由を出して 1 で終わる", () => {
    const shell = fake([FETCH, FETCH]);
    expect(main(["add", "security"], shell, NOW, holdSignals, UNIQUE)).toBe(1);
    expect(shell.ran.at(-1)).toBe(FETCH);
    expect(console.error).toHaveBeenCalledWith(`failed: ${FETCH}`);
  });

  it("途中で失敗したら、作りかけも、先に作ったものも消し、理由を出して 1 で終わる", () => {
    const failing = `${process.execPath} /repo/${PREPARE} /repo`;
    const shell = fake();
    const read: typeof shell.read = (command, args, cwd) => {
      const output = shell.read(command, args, cwd);
      if (command === process.execPath && cwd === SYNC) throw new Error(`failed: ${failing}`);
      return output;
    };
    expect(main(["add", "security", "sync"], { ...shell, read }, NOW, holdSignals, UNIQUE)).toBe(1);
    expect(shell.ran.slice(-3)).toEqual([prepare(SYNC), remove(SECURITY), remove(SYNC)]);
    expect(console.error).toHaveBeenCalledWith(`failed: ${failing}`);
    expect(console.log).not.toHaveBeenCalled();
  });

  it("worktree を作れなければ、その場所にあるものには触らない", () => {
    const shell = fake([make(SECURITY)]);
    expect(main(["add", "security"], shell, NOW, holdSignals, UNIQUE)).toBe(1);
    expect(shell.ran.at(-1)).toBe(make(SECURITY));
  });
});

it("add は、作り始める前に、途中で止められてもすぐには終わらないようにする", () => {
  const shell = fake();
  holdSignals.mockImplementation(() => expect(shell.ran).toEqual([]));
  expect(main(["add", "security"], shell, NOW, holdSignals, UNIQUE)).toBe(0);
  expect(holdSignals).toHaveBeenCalledOnce();
});

it("remove は、途中で止められたらすぐに終わるよう、そのままにする", () => {
  expect(main(["remove", SYNC], fake(), NOW, holdSignals)).toBe(0);
  expect(holdSignals).not.toHaveBeenCalled();
});

describe("remove", () => {
  it("渡した worktree を、変更や印が残っていても消す", () => {
    const shell = fake();
    expect(main(["remove", SECURITY, SYNC], shell, NOW, holdSignals)).toBe(0);
    expect(shell.ran).toEqual([LIST, remove(SECURITY), remove(SYNC)]);
  });

  it("add が作ったのではないものは、消さずに伝え、残りを消して 1 で終わる", () => {
    const other = "/repo/.claude/worktrees/audit-docs";
    const shell = fake();
    expect(main(["remove", other, SYNC], shell, NOW, holdSignals, UNIQUE, () => true)).toBe(1);
    expect(shell.ran).toEqual([LIST, remove(SYNC)]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(other));
    expect(console.log).not.toHaveBeenCalled();
  });

  it("もうないものは、そう伝えるだけで、残りを消して 0 で終わる", () => {
    const gone = `/repo/.claude/worktrees/audit-docs-20261223-063015-${UNIQUE}`;
    const shell = fake();
    expect(main(["remove", gone, SYNC], shell, NOW, holdSignals, UNIQUE, () => false)).toBe(0);
    expect(shell.ran).toEqual([LIST, remove(SYNC)]);
    expect(console.log).toHaveBeenCalledWith(`already gone: ${gone}`);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("1つ消せなくても、残りを消し、理由を出して 1 で終わる", () => {
    const shell = fake([remove(SECURITY)]);
    expect(main(["remove", SECURITY, SYNC], shell, NOW, holdSignals)).toBe(1);
    expect(shell.ran.at(-1)).toBe(remove(SYNC));
    expect(console.error).toHaveBeenCalledWith(`failed: ${remove(SECURITY)}`);
  });
});

it.each([
  ["何もない", []],
  ["作る名前がない", ["add"]],
  ["名前に / がある", ["add", "../security"]],
  ["消す場所がない", ["remove"]],
  ["消すのにコミットがある", ["remove", "--at", "main", SYNC]],
  ["知らない動きを頼む", ["list", "security"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fake();
  expect(main(args, shell, NOW, holdSignals)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
