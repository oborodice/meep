import { describe, expect, it } from "vitest";
import { squash } from "./squash.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

const REBASE = "git -c sequence.editor=: rebase -q --autosquash origin/main";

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

  it("確かめが落ちれば失敗とし、残りは流さない", () => {
    const shell = fakeShell(["npm run -s lint"]);
    expect(squash(shell)).toBe(false);
    expect(shell.ran).not.toContain("npm run -s format:check");
  });
});
