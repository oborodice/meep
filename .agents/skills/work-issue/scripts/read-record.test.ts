import { describe, expect, it, vi } from "vitest";
import { main, MAX_COMMITS, readRecord } from "./read-record.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

// 見出しと動かしたコマンド(フラグより前)を、出た順に並べる
function record(fails: string[], issue: string, pr?: string) {
  const shell = fakeShell(fails);
  const read = readRecord(shell, (line) => shell.ran.push(line), issue, pr);
  return { read, shown: shell.ran.map((line) => line.split(" --")[0]) };
}

describe("readRecord", () => {
  it("issue だけなら、issue だけを出す", () => {
    expect(record([], "7")).toEqual({
      read: true,
      shown: ["=== Issue #7", "gh issue view 7"],
    });
  });

  it("PR も渡せば、PR・レビューの本文・レビューのコメント・コミット・差分の一覧も、見出しの後に出す", () => {
    expect(record([], "7", "8")).toEqual({
      read: true,
      shown: [
        "gh api repos/{owner}/{repo}/pulls/8",
        "=== Issue #7",
        "gh issue view 7",
        "",
        "=== Pull request #8",
        "gh pr view 8",
        "",
        "=== Reviews",
        "gh api repos/{owner}/{repo}/pulls/8/reviews",
        "=== Review comments",
        "gh api repos/{owner}/{repo}/pulls/8/comments",
        "=== Commits",
        "gh api repos/{owner}/{repo}/pulls/8/commits",
        "",
        "=== Files",
        "gh pr diff 8",
      ],
    });
  });

  it("issue と PR のコメントには、書き直すときに要るアドレスも出す", () => {
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7", "8");
    const views = shell.ran.filter((line) => line.includes(" view "));
    const withAddress = expect.stringContaining("\\(.url)");
    expect(views).toEqual([withAddress, withAddress]);
  });

  it.each([
    ["レビューの本文", "reviews"],
    ["レビューのコメント", "comments"],
    ["コミット", "commits"],
  ])("PR の%sは、2ページ目以降も読む", (_, list) => {
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7", "8");
    expect(shell.ran).toContainEqual(expect.stringContaining(`pulls/8/${list} --paginate`));
  });

  // コミットの見出しと、コミットを読むコマンドの間に出たもの
  function noticeFor(commits: number) {
    const shell = fakeShell([], { "gh api repos/{owner}/{repo}/pulls/8 ": String(commits) });
    readRecord(shell, (line) => shell.ran.push(line), "7", "8");
    const list = shell.ran.findIndex((line) => line.includes("pulls/8/commits"));
    return shell.ran.slice(shell.ran.indexOf("=== Commits") + 1, list);
  }

  it("コミットが GitHub の出す件数を超えれば、一覧の前に、抜けている数を知らせる", () => {
    const total = MAX_COMMITS + 1;
    expect(noticeFor(total)).toEqual([
      `(GitHub lists only the newest ${MAX_COMMITS} of ${total} commits; missing: the oldest 1)`,
    ]);
  });

  it("コミットが GitHub の出す件数ちょうどなら、何も知らせない", () => {
    expect(noticeFor(MAX_COMMITS)).toEqual([]);
  });

  it("gh が失敗すれば、そこで止める", () => {
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7");
    const issueView = shell.ran[0] ?? "";
    expect(record([issueView], "7", "8")).toEqual({
      read: false,
      shown: ["gh api repos/{owner}/{repo}/pulls/8", "=== Issue #7", "gh issue view 7"],
    });
  });
});

describe("main", () => {
  // 見出しと動かしたコマンド(フラグより前)を、出た順に並べる
  function shown(fails: string[], args: string[]) {
    const shell = fakeShell(fails);
    const code = main(args, shell, (line) => shell.ran.push(line));
    return { code, shown: shell.ran.map((line) => line.split(" --")[0]) };
  }

  it("issue だけを渡せば、issue だけを出す", () => {
    expect(shown([], ["7"])).toEqual({ code: 0, shown: ["=== Issue #7", "gh issue view 7"] });
  });

  it("issue と PR を渡せば、PR の記録も出す", () => {
    const { code, shown: lines } = shown([], ["7", "8"]);
    expect(code).toBe(0);
    expect(lines).toContain("=== Pull request #8");
    expect(lines).toContain("gh pr diff 8");
  });

  it("gh が失敗すれば、1 で終わる", () => {
    expect(shown(["gh pr diff 8 --name-only"], ["7", "8"]).code).toBe(1);
  });

  it("コミットの数を読めなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const count = "gh api repos/{owner}/{repo}/pulls/8 --jq .commits";
    expect(shown([count], ["7", "8"]).code).toBe(1);
    expect(console.error).toHaveBeenCalledWith(`failed: ${count}`);
  });

  it.each([[[]], [["7", "8", "9"]], [["--pr", "8", "7"]]])(
    "引数が %j なら、何も読まずに、使い方を出して 2 で終わる",
    (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      expect(shown([], args)).toEqual({ code: 2, shown: [] });
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: node .claude/skills/work-issue/scripts/read-record.ts"),
      );
    },
  );
});
