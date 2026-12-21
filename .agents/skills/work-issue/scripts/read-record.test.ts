import { describe, expect, it } from "vitest";
import { readRecord } from "./read-record.ts";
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

  it("PR も渡せば、PR・レビューのコメント・コミット・差分の一覧も、見出しの後に出す", () => {
    expect(record([], "7", "8")).toEqual({
      read: true,
      shown: [
        "=== Issue #7",
        "gh issue view 7",
        "",
        "=== Pull request #8",
        "gh pr view 8",
        "",
        "=== Review comments",
        "gh api repos/{owner}/{repo}/pulls/8/comments",
        "=== Commits",
        "gh pr view 8",
        "",
        "=== Files",
        "gh pr diff 8",
      ],
    });
  });

  it("gh が失敗すれば、そこで止める", () => {
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7", "8");
    const issueView = shell.ran[0] ?? "";
    expect(record([issueView], "7", "8")).toEqual({
      read: false,
      shown: ["=== Issue #7", "gh issue view 7"],
    });
  });
});
