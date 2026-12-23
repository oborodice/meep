import { describe, expect, it, vi } from "vitest";
import { main, squash } from "./squash.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

const REBASE = "git -c sequence.editor=: rebase -q -i --autosquash --empty=drop origin/main";

describe("squash", () => {
  it("fixup をまとめてから、型・lint・書式を確かめる", () => {
    const shell = fakeShell([]);
    expect(squash(shell)).toBe(true);
    expect(shell.ran).toEqual([
      "git status --porcelain",
      REBASE,
      "git log --oneline origin/main..",
      "npm run -s check",
      "npm run -s lint",
      "npm run -s format:check",
    ]);
  });

  it("コミットしていない変更があれば、rebase せずに止める", () => {
    const shell = fakeShell([], { "git status --porcelain": " M a.ts" });
    expect(() => squash(shell)).toThrow("remaining changes");
    expect(shell.ran).not.toContain(REBASE);
  });

  it("rebase が止まれば、確かめずに止める", () => {
    const shell = fakeShell([REBASE]);
    expect(() => squash(shell)).toThrow(REBASE);
    expect(shell.ran.some((line) => line.startsWith("npm"))).toBe(false);
  });

  it("rebase がぶつかれば、ぶつかったファイルを挙げて止める", () => {
    const shell = fakeShell([REBASE], { "git diff --name-only --diff-filter=U": "AGENTS.md" });
    expect(() => squash(shell)).toThrow("conflicts in:\nAGENTS.md");
  });

  it("確かめが落ちれば失敗とする", () => {
    expect(squash(fakeShell(["npm run -s lint"]))).toBe(false);
  });
});

describe("main", () => {
  it("fixup をまとめて確かめ、通れば 0 で終わる", () => {
    const shell = fakeShell([]);
    expect(main([], shell)).toBe(0);
    expect(shell.ran).toContain(REBASE);
    expect(shell.ran).toContain("npm run -s format:check");
  });

  it("確かめが落ちれば、1 で終わる", () => {
    expect(main([], fakeShell(["npm run -s lint"]))).toBe(1);
  });

  it("まとめられなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main([], fakeShell([], { "git status --porcelain": " M a.ts" }))).toBe(1);
    expect(console.error).toHaveBeenCalledWith("commit or discard the remaining changes first");
  });

  it.each([[["origin/main"]], [["--all"]]])(
    "引数が %j なら、何もまとめずに、使い方を出して 2 で終わる",
    (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const shell = fakeShell([]);
      expect(main(args, shell)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: node .claude/skills/work-issue/scripts/squash.ts"),
      );
    },
  );
});
