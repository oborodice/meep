import { describe, expect, it, vi } from "vitest";
import { main, setupWorktree } from "./setup-worktree.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { PREPARE } from "../../working-rules/scripts/worktree.ts";
import { TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

const TOP = "/repo";
const PATH = "/repo/.claude/worktrees/fix";
const FETCH = "git fetch -q origin";
const ON_ORIGIN = "git -C /repo rev-parse -q --verify refs/remotes/origin/fix";
const LOCAL = "git -C /repo show-ref -q --verify refs/heads/fix";
const LOCK = `git -C /repo worktree lock --reason work-issue ${PATH}`;
const CURRENT = `git -C ${PATH} branch --show-current`;
const STATUS = `git -C ${PATH} status --porcelain`;
const COMMIT = "abc123";
const BRANCH = `git -C /repo branch -q --no-track -- fix ${COMMIT}`;
const RECORD = "git -C /repo config --local branch.fix.mayBePublic true";
const UPSTREAM = "git -C /repo branch -q --set-upstream-to=origin/main fix";
const TIP = "git -C /repo rev-parse refs/heads/fix";
const ADD = `git -C /repo worktree add -q --lock --reason work-issue ${PATH} fix`;
const SCRIPT = `/repo/${PREPARE}`;
const RUN_SCRIPT = `${process.execPath} ${SCRIPT} /repo`;
const REMOVE = `git -C /repo worktree remove --force --force ${PATH}`;
const CHECKOUT = `git -C ${PATH} checkout -q -B fix origin/fix`;
const DELETE_BRANCH = "git -C /repo branch -D fix";
const UNLOCK = `git -C /repo worktree unlock ${PATH}`;

// ほかに決めない限り、どのテストでも同じ答え
const fake = (fails: string[], outputs: Record<string, string> = {}) =>
  fakeShell(fails, {
    "git rev-parse --path-format=absolute --git-common-dir": `${TOP}/.git`,
    "git -C /repo rev-parse --verify origin/main^{commit}": COMMIT,
    [TIP]: COMMIT,
    [CURRENT]: "fix",
    ...outputs,
  });

const exists =
  (...paths: string[]) =>
  (path: string) =>
    paths.includes(path);

describe("新しい作業", () => {
  it("名前が空いていれば、origin/main から印を付けた worktree を作り、出してよい印を残し、プロジェクトのスクリプトで用意する", () => {
    const shell = fake([ON_ORIGIN, LOCAL]);
    expect(
      setupWorktree(shell, exists(SCRIPT), { branch: "fix", isNew: true, base: "main" }),
    ).toEqual({
      path: PATH,
      reused: false,
    });
    expect(shell.ran.slice(-5)).toEqual([BRANCH, RECORD, UPSTREAM, ADD, `(${PATH}) ${RUN_SCRIPT}`]);
  });

  it("ほかの取り寄せと重なって失敗しても、もう1度取り寄せて作る", () => {
    const shell = fake([FETCH, ON_ORIGIN, LOCAL]);
    expect(setupWorktree(shell, exists(), { branch: "fix", isNew: true, base: "main" }).path).toBe(
      PATH,
    );
  });

  it("2度とも取り寄せられなければ、古い main からは作らずに止める", () => {
    const shell = fake([FETCH, FETCH, ON_ORIGIN, LOCAL]);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow(FETCH);
    expect(shell.ran.at(-1)).toBe(FETCH);
  });

  it("用意できなければ、作った worktree とブランチを消して止める", () => {
    const shell = fake([ON_ORIGIN, LOCAL, RUN_SCRIPT]);
    expect(() =>
      setupWorktree(shell, exists(SCRIPT), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow(RUN_SCRIPT);
    expect(shell.ran.slice(-2)).toEqual([TIP, DELETE_BRANCH]);
    expect(shell.ran).toContain(REMOVE);
  });

  it.each([
    ["出してよいかの印を付ける", RECORD],
    ["upstream を決める", UPSTREAM],
    ["worktree を作る", ADD],
  ])("%s途中で止まれば(Ctrl-C)、先に作ったブランチを消して止める", (_, stoppedAt) => {
    const shell = fake([ON_ORIGIN, LOCAL, stoppedAt]);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow(stoppedAt);
    expect(shell.ran.slice(-3)).toEqual([stoppedAt, TIP, DELETE_BRANCH]);
  });

  it("止まった後にブランチを消せなくても、止まったもとの理由を伝える", () => {
    const shell = fake([ON_ORIGIN, LOCAL, ADD, DELETE_BRANCH]);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow(ADD);
  });

  it("途中で止まっても、作ったブランチにコミットが足されていれば、消さない", () => {
    const shell = fake([ON_ORIGIN, LOCAL, ADD], { [TIP]: "def456" });
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow(ADD);
    expect(shell.ran.at(-1)).toBe(TIP);
  });

  it("ブランチを作れなければ(同じ時に、ほかで同じ名前が作られた)、それを消さずに止める", () => {
    const shell = fake([ON_ORIGIN, LOCAL, BRANCH]);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow(BRANCH);
    expect(shell.ran.at(-1)).toBe(BRANCH);
  });

  it.each<[string, string[], string[]]>([
    ["worktree がある", [ON_ORIGIN, LOCAL], [PATH]],
    ["origin にブランチがある", [LOCAL], []],
    ["手元にブランチがある", [ON_ORIGIN], []],
  ])("%s名前では、何も作らずに止める", (_, fails, paths) => {
    const shell = fake(fails);
    expect(() =>
      setupWorktree(shell, exists(...paths), { branch: "fix", isNew: true, base: "main" }),
    ).toThrow("already taken");
    expect(shell.ran.filter((line) => line.includes("worktree"))).toEqual([]);
  });

  it("/ を含む名前では、そのままの名前のブランチを作り、/ を - にしたフォルダに取り出す", () => {
    const shell = fake([
      "git -C /repo rev-parse -q --verify refs/remotes/origin/claude/late/fix",
      "git -C /repo show-ref -q --verify refs/heads/claude/late/fix",
    ]);
    const work = { branch: "claude/late/fix", isNew: true, base: "main" };
    const path = `${TOP}/.claude/worktrees/claude-late-fix`;
    expect(setupWorktree(shell, exists(), work).path).toBe(path);
    expect(shell.ran).toContain(`git -C /repo branch -q --no-track -- claude/late/fix ${COMMIT}`);
    expect(shell.ran).toContain(
      `git -C /repo worktree add -q --lock --reason work-issue ${path} claude/late/fix`,
    );
  });

  it("/ を - にしたフォルダを、ほかのブランチがもう使っている名前では、何も作らずに止める", () => {
    const shell = fake([
      "git -C /repo rev-parse -q --verify refs/remotes/origin/claude/fix",
      "git -C /repo show-ref -q --verify refs/heads/claude/fix",
    ]);
    const work = { branch: "claude/fix", isNew: true, base: "main" };
    const path = `${TOP}/.claude/worktrees/claude-fix`;
    expect(() => setupWorktree(shell, exists(path), work)).toThrow("already taken");
    expect(shell.ran.filter((line) => line.includes("worktree"))).toEqual([]);
  });
});

describe("続きの作業", () => {
  it("origin にブランチがなければ、止める", () => {
    const shell = fake([ON_ORIGIN]);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow("origin/fix doesn't exist");
  });

  it("worktree がなければ、origin のブランチから印を付けて作る", () => {
    const shell = fake([]);
    expect(setupWorktree(shell, exists(), { branch: "fix", isNew: false, base: "main" })).toEqual({
      path: PATH,
      reused: false,
    });
    expect(shell.ran).toContain(
      `git -C /repo worktree add -q --lock --reason work-issue ${PATH} -B fix origin/fix`,
    );
  });

  it("用意できなければ、作った worktree だけを消して止める", () => {
    const shell = fake([RUN_SCRIPT]);
    expect(() =>
      setupWorktree(shell, exists(SCRIPT), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow(RUN_SCRIPT);
    expect(shell.ran.at(-1)).toBe(REMOVE);
  });

  it("前の worktree は、印を付けてから、origin のブランチに合わせて使い直す", () => {
    const shell = fake([]);
    expect(
      setupWorktree(shell, exists(PATH), { branch: "fix", isNew: false, base: "main" }),
    ).toEqual({
      path: PATH,
      reused: true,
    });
    expect(shell.ran.slice(-4)).toEqual([LOCK, STATUS, CURRENT, CHECKOUT]);
  });

  it("/ を含むブランチは、/ を - にしたフォルダに、そのままの名前で取り出す", () => {
    const shell = fake([]);
    const work = { branch: "claude/late/fix", isNew: false, base: "main" };
    const path = `${TOP}/.claude/worktrees/claude-late-fix`;
    expect(setupWorktree(shell, exists(), work).path).toBe(path);
    expect(shell.ran).toContain(
      `git -C /repo worktree add -q --lock --reason work-issue ${path} -B claude/late/fix origin/claude/late/fix`,
    );
  });

  it.each([
    ["同じフォルダになる、別のブランチにいれば", "claude-fix", "is on claude-fix, not on"],
    ["どのブランチにもいなければ(rebase の途中)", "", "is on no branch, not on"],
  ])("前の worktree が%s、触らずに、付けた印を外して止める", (_, current, message) => {
    const path = `${TOP}/.claude/worktrees/claude-fix`;
    const read = `git -C ${path} branch --show-current`;
    const shell = fake([], { [read]: current });
    expect(() =>
      setupWorktree(shell, exists(path), { branch: "claude/fix", isNew: false, base: "main" }),
    ).toThrow(
      `${message} claude/fix. If nobody needs that worktree, run: git worktree remove "${path}"`,
    );
    expect(shell.ran.slice(-2)).toEqual([read, `git -C /repo worktree unlock ${path}`]);
  });

  it("前の worktree に印が付いていれば(ほかのエージェントが使っている)、触らずに止める", () => {
    const shell = fake([LOCK]);
    expect(() =>
      setupWorktree(shell, exists(PATH), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow(
      `is locked: another agent is using it. If none is, run: git worktree unlock "${PATH}"`,
    );
    expect(shell.ran.at(-1)).toBe(LOCK);
  });

  it("前の worktree に変更が残っていれば、どのブランチにいるかを見る前に、付けた印を外して止める", () => {
    const shell = fake([], { [STATUS]: "UU a.ts", [CURRENT]: "" });
    expect(() =>
      setupWorktree(shell, exists(PATH), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow("uncommitted changes");
    expect(shell.ran.slice(-2)).toEqual([STATUS, UNLOCK]);
  });

  it("前の worktree を origin のブランチに合わせられなければ、消さずに、付けた印を外して止める", () => {
    const shell = fake([CHECKOUT]);
    expect(() =>
      setupWorktree(shell, exists(PATH), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow(CHECKOUT);
    expect(shell.ran.slice(-2)).toEqual([CHECKOUT, UNLOCK]);
  });
});

describe("フォークから PR を出す人の clone", () => {
  const REMOTES = { "git remote -v": "fork\thttps://github.com/someone/meep.git (push)" };
  const FETCH_FORK = "git fetch -q fork";
  const ON_FORK = "git -C /repo rev-parse -q --verify refs/remotes/fork/fix";

  it("続きの作業は、フォークからも取り寄せてから、フォークのブランチから作る", () => {
    const shell = fake([], REMOTES);
    setupWorktree(shell, exists(), { branch: "fix", isNew: false, base: "main" });
    expect(shell.ran.filter((line) => [FETCH, FETCH_FORK, ON_FORK].includes(line))).toEqual([
      FETCH,
      FETCH_FORK,
      ON_FORK,
    ]);
    expect(shell.ran).toContain(
      `git -C /repo worktree add -q --lock --reason work-issue ${PATH} -B fix fork/fix`,
    );
  });

  it("前の worktree は、フォークのブランチに合わせて使い直す", () => {
    const shell = fake([], REMOTES);
    setupWorktree(shell, exists(PATH), { branch: "fix", isNew: false, base: "main" });
    expect(shell.ran.at(-1)).toBe(`git -C ${PATH} checkout -q -B fix fork/fix`);
  });

  it("フォークから2度とも取り寄せられなければ、古いブランチからは作らずに止める", () => {
    const shell = fake([FETCH_FORK, FETCH_FORK], REMOTES);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow(FETCH_FORK);
    expect(shell.ran.at(-1)).toBe(FETCH_FORK);
  });

  it("フォークにブランチがなければ、そう言って止める", () => {
    const shell = fake([ON_FORK], REMOTES);
    expect(() =>
      setupWorktree(shell, exists(), { branch: "fix", isNew: false, base: "main" }),
    ).toThrow("fork/fix doesn't exist");
  });

  it("新しい作業は、フォークにある名前では止まり、空いていれば origin/main から作る", () => {
    const work = { branch: "fix", isNew: true, base: "main" };
    expect(() => setupWorktree(fake([LOCAL], REMOTES), exists(), work)).toThrow("already taken");
    const shell = fake([ON_FORK, LOCAL], REMOTES);
    setupWorktree(shell, exists(), work);
    expect(shell.ran).toContain(BRANCH);
    expect(shell.ran).toContain(UPSTREAM);
  });
});

it.each<[string, boolean, string[]]>([
  ["新しい作業は、取られたばかりの名前を空いているとみなさない", true, [ON_ORIGIN, LOCAL]],
  ["続きの作業は、古いブランチから始めない", false, []],
])("取り寄せてから、origin のブランチを見る(%s)", (_, isNew, fails) => {
  const shell = fake(fails);
  setupWorktree(shell, exists(), { branch: "fix", isNew, base: "main" });
  expect(shell.ran.filter((line) => [FETCH, ON_ORIGIN].includes(line))).toEqual([FETCH, ON_ORIGIN]);
});

it.each<[string, string, boolean, string[]]>([
  ["origin のブランチを探す", ON_ORIGIN, true, []],
  ["手元のブランチを探す", LOCAL, true, []],
  ["前の worktree に印を付ける", LOCK, false, [PATH]],
])("%s途中で止められれば(Ctrl-C)、答えとはみなさずに止める", (_, stoppedAt, isNew, paths) => {
  const shell = fake(isNew ? [ON_ORIGIN, LOCAL] : []);
  const attempt: Shell["attempt"] = (command, args) => {
    const result = shell.attempt(command, args);
    const stopped = [command, ...args].join(" ") === stoppedAt;
    return stopped ? { succeeded: false, output: "", stopped } : result;
  };
  expect(() =>
    setupWorktree({ ...shell, attempt }, exists(...paths), { branch: "fix", isNew, base: "main" }),
  ).toThrow("stopped during git");
  expect(shell.ran.at(-1)).toBe(stoppedAt);
});

describe("main", () => {
  it("--new を渡せば、新しい作業として origin/main から作り、道のりを出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([ON_ORIGIN, LOCAL]);
    expect(main(["--new", "fix"], shell, exists())).toBe(0);
    expect(shell.ran).toContain(UPSTREAM);
    expect(console.log).toHaveBeenCalledWith(PATH);
  });

  it("origin の既定のブランチが main でなければ、そこから作る", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([ON_ORIGIN, LOCAL], {
      ...TRUNK,
      "git -C /repo rev-parse --verify origin/trunk^{commit}": COMMIT,
    });
    expect(main(["--new", "fix"], shell, exists())).toBe(0);
    expect(shell.ran).toContain(UPSTREAM.replace("main", "trunk"));
  });

  it("--base も渡せば、そのブランチから作り、upstream に残す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([ON_ORIGIN, LOCAL], {
      "git -C /repo rev-parse --verify origin/first^{commit}": "def456",
    });
    expect(main(["--new", "fix", "--base", "first"], shell, exists())).toBe(0);
    expect(shell.ran).toContain("git -C /repo branch -q --no-track -- fix def456");
    expect(shell.ran).toContain("git -C /repo branch -q --set-upstream-to=origin/first fix");
  });

  it("--private も渡せば、出してはいけない印を付けて作る", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([ON_ORIGIN, LOCAL]);
    expect(main(["--new", "fix", "--private"], shell, exists())).toBe(0);
    expect(shell.ran).toContain("git -C /repo config --local branch.fix.mayBePublic false");
    expect(shell.ran).not.toContain(RECORD);
  });

  it("ブランチだけを渡せば、続きの作業として origin のブランチから作る", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fake([]);
    expect(main(["fix"], shell, exists())).toBe(0);
    expect(shell.ran).toContain(
      `git -C /repo worktree add -q --lock --reason work-issue ${PATH} -B fix origin/fix`,
    );
  });

  it("前の worktree を使い直せば、そう伝えてから道のりを出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const path = `${TOP}/.claude/worktrees/claude-fix`;
    const shell = fake([], { [`git -C ${path} branch --show-current`]: "claude/fix" });
    expect(main(["claude/fix"], shell, exists(path))).toBe(0);
    expect(shell.ran.at(-1)).toBe(`git -C ${path} checkout -q -B claude/fix origin/claude/fix`);
    expect(console.error).toHaveBeenCalledWith(
      "reusing the existing worktree, at the pushed state of claude/fix",
    );
    expect(console.log).toHaveBeenCalledWith(path);
  });

  it("作れなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(["fix"], fake([ON_ORIGIN]), exists())).toBe(1);
    expect(console.error).toHaveBeenCalledWith(
      "origin/fix doesn't exist; for new work, pass --new",
    );
  });

  it.each([
    [[]],
    [["fix", "other"]],
    [["--new"]],
    [["--old", "fix"]],
    [["--base", "first", "fix"]],
    [["--private", "fix"]],
  ])("引数が %j なら、何も作らずに、使い方を出して 2 で終わる", (args) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([]);
    expect(main(args, shell, exists())).toBe(2);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("usage: node <skills>/work-issue/scripts/setup-worktree.ts"),
    );
  });
});
