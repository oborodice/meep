import { describe, expect, it, vi } from "vitest";
import { findConflicts, main } from "./pr-conflicts.ts";
import { ASKING, TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

const LIST =
  "gh api repos/{owner}/{repo}/pulls?state=open&per_page=100 --paginate --jq .[] | {number, title, head: .head.sha}";
const MERGE =
  "git -c core.quotePath=false merge-tree --write-tree --name-only --no-messages origin/main";
const OPEN = [
  { number: 12, title: "Add a", head: "aaa111" },
  { number: 34, title: "Fix b", head: "bbb222" },
];
// gh は、PR を1行に1つずつ出す
const LISTED = OPEN.map((pr) => JSON.stringify(pr)).join("\n");

describe("findConflicts", () => {
  it("main と、開いた PR の先頭のコミットを取ってきてから、PR ごとに merge を試す", () => {
    const shell = fakeShell([], { [LIST]: LISTED });
    expect(findConflicts(shell)).toEqual([]);
    expect(shell.ran).toEqual([
      LIST,
      ...ASKING,
      "git fetch -q origin main pull/12/head pull/34/head",
      `${MERGE} aaa111`,
      `${MERGE} bbb222`,
    ]);
  });

  it("既定のブランチの名前が違えば、それと比べる", () => {
    const shell = fakeShell([], { [LIST]: LISTED, ...TRUNK });
    findConflicts(shell);
    expect(shell.ran).toContain("git fetch -q origin trunk pull/12/head pull/34/head");
    expect(shell.ran).toContain(`${MERGE.replace("main", "trunk")} aaa111`);
  });

  it("ほかの取り寄せと重なって失敗しても、もう1度取り寄せて試す", () => {
    const shell = fakeShell(["git fetch -q origin main"]);
    expect(findConflicts(shell)).toEqual([]);
  });

  it("2度とも取り寄せられなければ、古い main と比べずに止める", () => {
    const fetch = "git fetch -q origin main";
    const shell = fakeShell([fetch, fetch]);
    expect(() => findConflicts(shell)).toThrow(fetch);
  });

  it("ぶつかる PR だけを、ぶつかるファイルと返す", () => {
    const shell = fakeShell([`${MERGE} bbb222`], {
      [LIST]: LISTED,
      [`${MERGE} bbb222`]:
        "af46a77386f927b5d4a95629354ecf59dc2c4371\ndocs/CODE.md\nsrc/App.svelte\n",
    });
    expect(findConflicts(shell)).toEqual([
      { number: 34, title: "Fix b", files: ["docs/CODE.md", "src/App.svelte"] },
    ]);
  });

  it("開いた PR がなければ、main だけを取ってくる", () => {
    const shell = fakeShell([]);
    expect(findConflicts(shell)).toEqual([]);
    expect(shell.ran).toEqual([LIST, ...ASKING, "git fetch -q origin main"]);
  });
});

describe("main", () => {
  it("ぶつかる PR を、番号と題、その下にファイルを並べて出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fakeShell([`${MERGE} aaa111`], {
      [LIST]: LISTED,
      [`${MERGE} aaa111`]: "af46a77386f927b5d4a95629354ecf59dc2c4371\nAGENTS.md\n",
    });
    expect(main([], shell)).toBe(0);
    expect(console.log).toHaveBeenCalledWith("#12 Add a\n  AGENTS.md");
  });

  it("ぶつかる PR がなければ、そう出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(main([], fakeShell([], { [LIST]: LISTED }))).toBe(0);
    expect(console.log).toHaveBeenCalledWith("No open pull request conflicts with origin/main.");
  });

  it("比べられない PR は(木が出ない)、そのわけを出し、残りも比べて、1 で終わる", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const shell = fakeShell([`${MERGE} aaa111`, `${MERGE} bbb222`], {
      [LIST]: LISTED,
      [`${MERGE} aaa111`]:
        "error: Could not read aaa111\nfatal: refusing to merge unrelated histories\n",
      [`${MERGE} bbb222`]: "af46a77386f927b5d4a95629354ecf59dc2c4371\nAGENTS.md\n",
    });
    expect(main([], shell)).toBe(1);
    expect(vi.mocked(console.log).mock.calls).toEqual([
      [
        "#12 Add a\n  couldn't be compared:\n" +
          "  error: Could not read aaa111\n  fatal: refusing to merge unrelated histories",
      ],
      ["#34 Fix b\n  AGENTS.md"],
    ]);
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
        expect.stringContaining("usage: node <skills>/merge-pr/scripts/pr-conflicts.ts"),
      );
    },
  );
});
