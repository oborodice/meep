import { describe, expect, it, vi } from "vitest";
import { findConflicts, main, MAX_OPEN } from "./pr-conflicts.ts";
import { fakeShell } from "./test/fake-shell.ts";

const LIST = `gh pr list --state open --limit ${MAX_OPEN} --json number,title,headRefOid`;
const MERGE =
  "git -c core.quotePath=false merge-tree --write-tree --name-only --no-messages origin/main";
const OPEN = [
  { number: 12, title: "Add a", headRefOid: "aaa111" },
  { number: 34, title: "Fix b", headRefOid: "bbb222" },
];

describe("findConflicts", () => {
  it("main と、開いた PR の先頭のコミットを取ってきてから、PR ごとに merge を試す", () => {
    const shell = fakeShell([], { [LIST]: JSON.stringify(OPEN) });
    expect(findConflicts(shell)).toEqual([]);
    expect(shell.ran).toEqual([
      LIST,
      "git fetch -q origin main pull/12/head pull/34/head",
      `${MERGE} aaa111`,
      `${MERGE} bbb222`,
    ]);
  });

  it("ほかの取り寄せと重なって失敗しても、もう1度取り寄せて試す", () => {
    const shell = fakeShell(["git fetch -q origin main"], { [LIST]: "[]" });
    expect(findConflicts(shell)).toEqual([]);
  });

  it("2度とも取り寄せられなければ、古い main と比べずに止める", () => {
    const fetch = "git fetch -q origin main";
    const shell = fakeShell([fetch, fetch], { [LIST]: "[]" });
    expect(() => findConflicts(shell)).toThrow(fetch);
  });

  it("ぶつかる PR だけを、ぶつかるファイルと返す", () => {
    const shell = fakeShell([`${MERGE} bbb222`], {
      [LIST]: JSON.stringify(OPEN),
      [`${MERGE} bbb222`]:
        "af46a77386f927b5d4a95629354ecf59dc2c4371\ndocs/CODE.md\nsrc/App.svelte\n",
    });
    expect(findConflicts(shell)).toEqual([
      { number: 34, title: "Fix b", files: ["docs/CODE.md", "src/App.svelte"] },
    ]);
  });

  it("merge-tree が動けなければ(木が出なければ)、その PR を挙げて止める", () => {
    const shell = fakeShell([`${MERGE} aaa111`], {
      [LIST]: JSON.stringify(OPEN),
      [`${MERGE} aaa111`]: "merge-tree: aaa111 - not something we can merge\n",
    });
    expect(() => findConflicts(shell)).toThrow(
      "git merge-tree failed for #12: merge-tree: aaa111 - not something we can merge",
    );
  });

  it("開いた PR がなければ、main だけを取ってくる", () => {
    const shell = fakeShell([], { [LIST]: "[]" });
    expect(findConflicts(shell)).toEqual([]);
    expect(shell.ran).toEqual([LIST, "git fetch -q origin main"]);
  });
});

describe("main", () => {
  it("ぶつかる PR を、番号と題、その下にファイルを並べて出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fakeShell([`${MERGE} aaa111`], {
      [LIST]: JSON.stringify(OPEN),
      [`${MERGE} aaa111`]: "af46a77386f927b5d4a95629354ecf59dc2c4371\nAGENTS.md\n",
    });
    expect(main([], shell)).toBe(0);
    expect(console.log).toHaveBeenCalledWith("#12 Add a\n  AGENTS.md");
  });

  it("ぶつかる PR がなければ、そう出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(main([], fakeShell([], { [LIST]: JSON.stringify(OPEN) }))).toBe(0);
    expect(console.log).toHaveBeenCalledWith("No open pull request conflicts with origin/main.");
  });

  it("PR の一覧を取れなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main([], fakeShell([LIST]))).toBe(1);
    expect(console.error).toHaveBeenCalledWith(`failed: ${LIST}`);
  });

  it.each([[["origin/main"]], [["--all"]]])(
    "引数が %j なら、何も動かさずに、使い方を出して 2 で終わる",
    (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const shell = fakeShell([]);
      expect(main(args, shell)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: node scripts/pr-conflicts.ts"),
      );
    },
  );
});
