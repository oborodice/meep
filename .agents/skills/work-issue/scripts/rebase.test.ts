import { describe, expect, it, vi } from "vitest";
import { passesChecks, rebaseOntoBase } from "./rebase.ts";
import { readNpmProject } from "./test/npm-project.ts";
import { isAsking, TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

const REBASE = "git rebase -q origin/main";
const CONFLICTS = "git -c core.quotePath=false diff --name-only --diff-filter=U";
const FORK_POINT = "git merge-base --fork-point origin/first HEAD";
const LOG = "git log --no-merges --cherry-pick";
// base にだけある題、自分のものになる題、前の base にだけある題
const gained = (base: string) => `${LOG} --right-only --format=%s HEAD...origin/${base}`;
const own = (base: string) => `${LOG} --left-only --format=%s HEAD...origin/${base}`;
const LEFT = `${LOG} --left-only --format=%s abc123...origin/first`;

// 載せ直した後に残る、自分のコミット
const rest = (base: string) => `git log --format=%s origin/${base}..`;
// 前の base の、置いていくコミット
const OLD = "git log --no-merges --format=%s origin/first..abc123";

const rebased = (ran: string[]) => ran.filter((line) => line.startsWith("git rebase"));

describe("rebaseOntoBase", () => {
  it("base が main なら、渡したとおりに origin/main の上へ rebase する", () => {
    const shell = fakeShell([], { "git merge-base": "abc123" });
    rebaseOntoBase(shell, "main", ["-c", "sequence.editor=:", "rebase", "-q"]);
    expect(shell.ran).toContain("git -c sequence.editor=: rebase -q origin/main");
  });

  it("既定のブランチが main でなくても、分かれた所を探さずに、その上へ rebase する", () => {
    const shell = fakeShell([], {
      ...TRUNK,
    });
    rebaseOntoBase(shell, "trunk", ["rebase", "-q"]);
    expect(rebased(shell.ran)).toEqual(["git rebase -q origin/trunk"]);
  });

  it("base を取ってきてから、どのコミットを移すか決める", () => {
    const shell = fakeShell([], { [FORK_POINT]: "abc123" });
    rebaseOntoBase(shell, "first", ["rebase", "-q"]);
    const ran = shell.ran.filter((command) => !isAsking(command));
    expect(ran.slice(0, 2)).toEqual(["git fetch -q origin refs/heads/first", FORK_POINT]);
  });

  it("ほかの取り寄せと重なって失敗しても、もう1度取り寄せて rebase する", () => {
    const shell = fakeShell(["git fetch -q origin refs/heads/main"], {
      "git merge-base": "abc123",
    });
    rebaseOntoBase(shell, "main", ["rebase", "-q"]);
    expect(rebased(shell.ran)).toEqual([REBASE]);
  });

  it("base が別のブランチなら、前に載っていた先頭より後のコミットだけを移す", () => {
    const shell = fakeShell([], {
      [FORK_POINT]: "abc123",
      [gained("first")]: "Add a\nAdd b",
      // 書き換えられて、新しい版が base にある
      [LEFT]: "Add a",
      [own("first")]: "Use a",
    });
    rebaseOntoBase(shell, "first", ["rebase", "-q"]);
    expect(shell.ran).toContain(`${own("first")} ^abc123`);
    expect(rebased(shell.ran)).toEqual(["git rebase -q --onto origin/first abc123"]);
  });

  it("前の base のコミットを置いていくなら、数と題を出してから rebase する", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell(["git rebase -q --onto origin/first abc123"], {
      [FORK_POINT]: "abc123",
      [OLD]: "Add b\nAdd a",
    });
    expect(() => rebaseOntoBase(shell, "first", ["rebase", "-q"])).toThrow();
    expect(error.mock.calls).toEqual([
      ["leaving out 2 old commit(s) of origin/first: Add b; Add a"],
    ]);
  });

  it("base が進んだだけで、置いていくコミットがなければ、何も出さない", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    rebaseOntoBase(fakeShell([], { [FORK_POINT]: "abc123" }), "first", ["rebase", "-q"]);
    expect(error).not.toHaveBeenCalled();
  });

  it.each(["fixup! Add a", "squash! Add a", "amend! Add a"])(
    "載せ直した後に「%s」が残っていれば、それだけを挙げて止める",
    (left) => {
      const shell = fakeShell([], { [rest("main")]: `Add b\n${left}\nMention fixup! commits` });
      expect(() => rebaseOntoBase(shell, "main", ["rebase", "-q"])).toThrow(
        `left on the branch:\n${left}\nrun squash.ts`,
      );
      expect(rebased(shell.ran)).toEqual([REBASE]);
    },
  );

  it("前に載っていた先頭がわからなければ、動かす命令を添えて、rebase せずに止める", () => {
    const shell = fakeShell([FORK_POINT]);
    expect(() => rebaseOntoBase(shell, "first", ["rebase", "-q"])).toThrow(
      "run git rebase --force-rebase --onto origin/first <that commit>",
    );
    expect(rebased(shell.ran)).toEqual([]);
  });

  it.each(["main", "first"])(
    "自分のものになるコミットと同じ題の、違うコミットが %s にあれば、題を挙げて、rebase せずに止める",
    (base) => {
      const shell = fakeShell([], {
        [FORK_POINT]: "abc123",
        [gained(base)]: "Add a\nAdd b",
        [own(base)]: "Add a\nUse a",
      });
      expect(() => rebaseOntoBase(shell, base, ["rebase", "-q"])).toThrow(
        /same subjects:\nAdd a\nfind/,
      );
      expect(rebased(shell.ran)).toEqual([]);
    },
  );

  it("前の base にあったコミットが、今の base になければ、題を挙げて、rebase せずに止める", () => {
    const shell = fakeShell([], {
      [FORK_POINT]: "abc123",
      [gained("first")]: "Add a",
      [LEFT]: "Add a\nAdd c",
    });
    expect(() => rebaseOntoBase(shell, "first", ["rebase", "-q"])).toThrow(
      /no longer has these commits:\nAdd c\nfind/,
    );
    expect(rebased(shell.ran)).toEqual([]);
  });

  it("ぶつかれば、ぶつかったファイルを挙げ、解いてからの道を添えて止める", () => {
    const shell = fakeShell([REBASE], { [CONFLICTS]: "docs/TESTING.md\nsrc/App.svelte" });
    expect(() => rebaseOntoBase(shell, "main", ["rebase", "-q"])).toThrow(
      "the rebase onto origin/main stopped on conflicts in:\ndocs/TESTING.md\nsrc/App.svelte\n" +
        "resolve them, run git rebase --continue, then run this script again",
    );
    // 途中の rebase は、解くために残す
    expect(shell.ran.some((line) => line.includes("--abort"))).toBe(false);
  });

  it("ぶつかったのでなく止まれば、git の言葉のまま止める", () => {
    expect(() => rebaseOntoBase(fakeShell([REBASE]), "main", ["rebase", "-q"])).toThrow(
      `failed: ${REBASE}`,
    );
  });
});

describe("passesChecks", () => {
  it("型・lint・書式を順に確かめ、全部通れば true", () => {
    const shell = fakeShell([]);
    expect(passesChecks(shell, readNpmProject)).toBe(true);
    expect(shell.ran).toEqual(["npm run -s check", "npm run -s lint", "npm run -s format:check"]);
  });

  it("確かめが落ちれば false とし、残りは流さない", () => {
    const shell = fakeShell(["npm run -s lint"]);
    expect(passesChecks(shell, readNpmProject)).toBe(false);
    expect(shell.ran).not.toContain("npm run -s format:check");
  });

  it("package.json にないコマンドは、ないと言って飛ばし、あるものは確かめる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell(["npm run -s lint"]);
    expect(passesChecks(shell, () => '{"scripts":{"lint":"x","test":"y"}}')).toBe(false);
    expect(shell.ran).toEqual(["npm run -s lint"]);
    expect(console.error).toHaveBeenCalledWith(
      "not checked, since package.json has no such script: check, format:check",
    );
  });

  it.each([
    ["package.json がない", undefined],
    ["package.json に scripts がない", "{}"],
  ])("%sプロジェクトでは、何も流さず、落ちたともしない", (_, packageJson) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([]);
    const readFile = () => {
      if (packageJson === undefined) throw Object.assign(new Error(), { code: "ENOENT" });
      return packageJson;
    };
    expect(passesChecks(shell, readFile)).toBe(true);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("check, lint, format"));
  });
});
