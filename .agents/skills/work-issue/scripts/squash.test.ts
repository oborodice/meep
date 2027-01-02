import { describe, expect, it, vi } from "vitest";
import { main, squash } from "./squash.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

// ほかに決めない限り、main に入るブランチ
const fake = (fails: string[], outputs: Record<string, string> = {}) =>
  fakeShell(fails, { "git branch --show-current": "fix", ...outputs });

const CHECKS = ["types", "lint"];
const ARGS = CHECKS.flatMap((command) => ["--check", command]);
const REBASE = "git -c sequence.editor=: rebase -q -i --autosquash --empty=drop origin/main";
const CONFLICTS = "git -c core.quotePath=false diff --name-only --diff-filter=U";

describe("squash", () => {
  it("fixup をまとめてから、渡したコマンドで確かめる", () => {
    const shell = fake([]);
    expect(squash(shell, CHECKS)).toBe(true);
    expect(shell.ran[0]).toBe("git status --porcelain");
    expect(shell.ran.slice(shell.ran.indexOf(REBASE))).toEqual([
      REBASE,
      "git log --format=%s origin/main..",
      "git log --oneline origin/main..",
      "git rev-parse --show-toplevel",
      "sh -c types",
      "sh -c lint",
    ]);
  });

  it("別の PR のブランチに入る PR なら、そのブランチの上でまとめる", () => {
    const shell = fake([], {
      "gh api repos/{owner}/{repo}/pulls?state=open": '{"base":"first"}',
      "git merge-base --fork-point origin/first HEAD": "abc123",
    });
    squash(shell, CHECKS);
    expect(shell.ran).toContain(REBASE.replace("origin/main", "--onto origin/first abc123"));
    expect(shell.ran).toContain("git log --oneline origin/first..");
  });

  it("コミットしていない変更があれば、rebase せずに止める", () => {
    const shell = fake([], { "git status --porcelain": " M a.ts" });
    expect(() => squash(shell, CHECKS)).toThrow("remaining changes");
    expect(shell.ran).not.toContain(REBASE);
  });

  it("rebase が止まれば、確かめずに止める", () => {
    const shell = fake([REBASE]);
    expect(() => squash(shell, CHECKS)).toThrow(REBASE);
    expect(shell.ran.some((line) => line.startsWith("sh "))).toBe(false);
  });

  it("rebase がぶつかれば、ぶつかったファイルを挙げて止める", () => {
    const shell = fake([REBASE], { [CONFLICTS]: "AGENTS.md" });
    expect(() => squash(shell, CHECKS)).toThrow("conflicts in:\nAGENTS.md");
  });

  it("確かめが落ちれば失敗とする", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(squash(fake(["sh -c lint"]), CHECKS)).toBe(false);
  });
});

describe("main", () => {
  it("fixup をまとめて確かめ、通れば 0 で終わる", () => {
    const shell = fake([]);
    expect(main(ARGS, shell)).toBe(0);
    expect(shell.ran).toContain(REBASE);
    expect(shell.ran).toContain("sh -c lint");
  });

  it("確かめが落ちれば、1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(ARGS, fake(["sh -c lint"]))).toBe(1);
  });

  it("まとめられなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(ARGS, fake([], { "git status --porcelain": " M a.ts" }))).toBe(1);
    expect(console.error).toHaveBeenCalledWith("commit or discard the remaining changes first");
  });

  it("確かめるものがないと言われれば、まとめるだけで、0 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([]);
    expect(main(["--nothing-to-check"], shell)).toBe(0);
    expect(shell.ran).toContain(REBASE);
    expect(shell.ran.some((line) => line.startsWith("sh "))).toBe(false);
  });

  it("何で確かめるかを渡さなければ、何もまとめずに、そう言って 2 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fake([]);
    expect(main([], shell)).toBe(2);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("nothing was changed or checked"),
    );
  });

  it.each([[["origin/main"]], [["--all"]]])(
    "引数が %j なら、何もまとめずに、使い方を出して 2 で終わる",
    (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const shell = fake([]);
      expect(main([...ARGS, ...args], shell)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: node <skills>/work-issue/scripts/squash.ts"),
      );
    },
  );
});
