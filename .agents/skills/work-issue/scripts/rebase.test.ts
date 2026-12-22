import { describe, expect, it } from "vitest";
import { passesChecks, rebaseOntoMain } from "./rebase.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

const REBASE = ["rebase", "-q", "origin/main"];
const CONFLICTS = "git diff --name-only --diff-filter=U";

describe("rebaseOntoMain", () => {
  it("渡したとおりに rebase する", () => {
    const shell = fakeShell([]);
    rebaseOntoMain(shell, ["-c", "sequence.editor=:", ...REBASE]);
    expect(shell.ran).toEqual(["git -c sequence.editor=: rebase -q origin/main"]);
  });

  it("ぶつかれば、ぶつかったファイルを挙げ、解いてからの道を添えて止める", () => {
    const shell = fakeShell(["git rebase -q origin/main"], {
      [CONFLICTS]: "docs/REVIEWING.md\nsrc/App.svelte",
    });
    expect(() => rebaseOntoMain(shell, REBASE)).toThrow(
      "the rebase onto origin/main stopped on conflicts in:\ndocs/REVIEWING.md\nsrc/App.svelte\n" +
        "resolve them, run git rebase --continue, then run this script again",
    );
    // 途中の rebase は、解くために残す
    expect(shell.ran.some((line) => line.includes("--abort"))).toBe(false);
  });

  it("ぶつかったのでなく止まれば、git の言葉のまま止める", () => {
    const shell = fakeShell(["git rebase -q origin/main"]);
    expect(() => rebaseOntoMain(shell, REBASE)).toThrow("failed: git rebase -q origin/main");
  });
});

describe("passesChecks", () => {
  it("型・lint・書式を順に確かめ、全部通れば true", () => {
    const shell = fakeShell([]);
    expect(passesChecks(shell)).toBe(true);
    expect(shell.ran).toEqual(["npm run -s check", "npm run -s lint", "npm run -s format:check"]);
  });

  it("確かめが落ちれば false とし、残りは流さない", () => {
    const shell = fakeShell(["npm run -s lint"]);
    expect(passesChecks(shell)).toBe(false);
    expect(shell.ran).not.toContain("npm run -s format:check");
  });
});
