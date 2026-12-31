import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { moveOntoMain } from "./onto-main.ts";

const TEMP = "/tmp/merge-pr";
const MERGES = "git rev-list --merges origin/main..aaa";
const REBASE = "git rebase -q origin/main";
const RANGE_DIFF = "git range-diff --no-color origin/main aaa bbb";
const DIFF = "git diff -U0 --no-renames --binary origin/main...";
const PUSH = "git push -q --force-with-lease=refs/heads/fix:aaa origin bbb:refs/heads/fix";
const REMOVE = `git -C /repo worktree remove --force ${TEMP}`;

// 行の番号と、ファイルの中身の番号(index)は、載せ直すと変わる
const diffOf = (index: string, line: number, added: string) =>
  [
    "diff --git a/a b/a",
    `index ${index} 100644`,
    "--- a/a",
    "+++ b/a",
    `@@ -${line} +${line} @@`,
    "-10",
    `+${added}`,
  ].join("\n");
const OUTPUTS = {
  "git rev-parse --show-toplevel": "/repo",
  "git rev-parse HEAD": "bbb",
  [RANGE_DIFF]: "1:  aaa = 1:  bbb Fix",
  [`${DIFF}aaa`]: diffOf("0ff3bbb..6c69c71", 10, "ten"),
  [`${DIFF}bbb`]: diffOf("4a12999..b0f9ccd", 14, "ten"),
};

const move = (shell: ReturnType<typeof fakeShell>) => moveOntoMain(shell, "fix", "aaa", () => TEMP);

describe("moveOntoMain", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("その間だけの worktree で載せ直し、足し引きした行が同じなら、承認されたコミットからだけ push して、新しいコミットを返す", () => {
    const shell = fakeShell([], OUTPUTS);
    expect(move(shell)).toBe("bbb");
    expect(shell.ran).toEqual([
      MERGES,
      "git rev-parse --show-toplevel",
      `git -C /repo worktree add -q --detach ${TEMP} aaa`,
      `(${TEMP}) ${REBASE}`,
      `(${TEMP}) git rev-parse HEAD`,
      RANGE_DIFF,
      `${DIFF}aaa`,
      `${DIFF}bbb`,
      PUSH,
      REMOVE,
    ]);
    expect(console.log).toHaveBeenCalledWith(OUTPUTS[RANGE_DIFF]);
  });

  it("足し引きした行が変われば、push せずに止める", () => {
    const shell = fakeShell([], {
      ...OUTPUTS,
      [`${DIFF}bbb`]: diffOf("4a12999..b0f9ccd", 14, "x"),
    });
    expect(() => move(shell)).toThrow("changed what the branch adds or removes");
    expect(shell.ran).not.toContain(PUSH);
    expect(shell.ran.at(-1)).toBe(REMOVE);
  });

  it("ぶつかれば、git の言葉を出し、push せずに止める", () => {
    const shell = fakeShell([REBASE], {
      ...OUTPUTS,
      [REBASE]: "CONFLICT (content): Merge conflict in a\n",
    });
    expect(() => move(shell)).toThrow(
      "the rebase onto origin/main failed, and nothing was pushed:\nCONFLICT (content): Merge conflict in a",
    );
    expect(shell.ran).not.toContain(PUSH);
    expect(shell.ran.at(-1)).toBe(REMOVE);
  });

  it("マージのコミットがあれば、載せ直さずに止める", () => {
    const shell = fakeShell([], { ...OUTPUTS, [MERGES]: "ccc" });
    expect(() => move(shell)).toThrow("fix holds merge commits");
    expect(shell.ran).toEqual([MERGES]);
  });
});
