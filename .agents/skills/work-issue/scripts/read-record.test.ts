import { describe, expect, it, vi } from "vitest";
import { main, MAX_COMMITS, readRecord } from "./read-record.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

// 見出しと動かしたコマンド(フラグより前)を、出た順に並べる
function record(fails: string[], issue: string, pr?: string) {
  const shell = fakeShell(fails);
  const read = readRecord(shell, (line) => shell.ran.push(line), issue, pr);
  return { read, shown: shell.ran.map((line) => line.split(" --")[0]) };
}

const NONE_OPEN = '=== Open pull requests for this issue: none says "Closes" or "Part of"';
const NONE_MERGED =
  '=== Merged pull requests for this issue: none says "Closes" or "Part of" before its first heading';

describe("readRecord", () => {
  it("issue だけなら、issue と、それに取りかかっている開いた PR と、マージされた PR を出す", () => {
    expect(record([], "7")).toEqual({
      read: true,
      shown: [
        "gh api repos/{owner}/{repo}/pulls?state=all&per_page=100",
        "=== Issue #7",
        "gh api repos/{owner}/{repo}/issues/7",
        "gh api repos/{owner}/{repo}/issues/7/comments?per_page=100",
        "",
        NONE_OPEN,
        NONE_MERGED,
      ],
    });
  });

  const OPEN = { title: "Fix it", author_association: "MEMBER", state: "open", merged_at: null };
  const MERGED = { ...OPEN, state: "closed", merged_at: "2026-12-26T00:00:00Z" };

  // GitHub の PR の一覧がこれらのとき、issue #7 の後に並べるもの
  function listedFor(...pullRequests: object[]) {
    const all = pullRequests.map((each) => JSON.stringify(each)).join("\n");
    const printed: string[] = [];
    readRecord(fakeShell([], { "gh api": all }), (line) => printed.push(line), "7");
    return printed.slice(printed.indexOf("") + 1);
  }

  it.each([
    ["Closes #7\n\n## What changed", "Closes #7"],
    ["Closes #6, closes #7", "closes #7"],
    ["Part of #7", "Part of #7"],
    ["Part of #5, #6 and #7", "Part of #5, #6 and #7"],
    ["Part of #6, and #7", "Part of #6, and #7"],
    ["Part of step 2 of #7", "Part of step 2 of #7"],
    ["Part of #7 and #8", "Part of #7"],
    ["Fixes: #7", "Fixes: #7"],
    ["Fix #7", "Fix #7"],
    ["Fixed #7", "Fixed #7"],
    ["Closed #7", "Closed #7"],
    ["Close #7", "Close #7"],
    ["Resolve #7", "Resolve #7"],
    ["Resolved #7", "Resolved #7"],
    ["This resolves #7.", "resolves #7"],
  ])(
    "本文が %j の開いた PR は、その言葉と書いた人の関わりを添えて並べ、作り直さないよう知らせる",
    (body, words) => {
      expect(listedFor({ ...OPEN, number: 8, body })).toEqual([
        expect.stringMatching(/^=== Open .*don't build the same again/),
        `#8 (${words}, by MEMBER) Fix it`,
        NONE_MERGED,
      ]);
    },
  );

  it.each([
    [null],
    ["Closes #70"],
    ["Closes #17"],
    ["The prefix #7"],
    ["Found while working on #7"],
    ["Part of #5; leaves #7 open"],
    ["Part of the audit. Found beside #7"],
    ["Part of the audit\n\nFound beside #7"],
  ])("本文が %j の PR は、開いていてもマージされていても、並べない", (body) => {
    const listed = listedFor({ ...OPEN, number: 8, body }, { ...MERGED, number: 9, body });
    expect(listed).toEqual([NONE_OPEN, NONE_MERGED]);
  });

  it("取りかかっている PR がいくつもあれば、開いたものとマージされたものに分けて、全部を並べる", () => {
    const body = "Part of #7";
    const listed = listedFor(
      { ...OPEN, number: 12, body },
      { ...MERGED, number: 11, body },
      { ...OPEN, number: 10, body, author_association: "NONE" },
      { ...MERGED, number: 9, body: "Closes #7" },
      { ...OPEN, number: 8, body: "Closes #6" },
    );
    expect(listed).toEqual([
      expect.stringMatching(/^=== Open /),
      "#12 (Part of #7, by MEMBER) Fix it",
      "#10 (Part of #7, by NONE) Fix it",
      expect.stringMatching(/^=== Merged .*look on the default branch/),
      "#11 (Part of #7, by MEMBER) Fix it",
      "#9 (Closes #7, by MEMBER) Fix it",
    ]);
  });

  it("マージされずに閉じた PR は、並べない", () => {
    const listed = listedFor({ ...MERGED, merged_at: null, number: 8, body: "Closes #7" });
    expect(listed).toEqual([NONE_OPEN, NONE_MERGED]);
  });

  it("最初の見出しより後の言葉は、開いた PR のものだけを拾う", () => {
    const body = 'Closes #6\n\n## Decisions\n\nFound by the text, such as "Closes #7"';
    const listed = listedFor({ ...OPEN, number: 9, body }, { ...MERGED, number: 8, body });
    expect(listed).toEqual([
      expect.stringMatching(/^=== Open /),
      "#9 (Closes #7, by MEMBER) Fix it",
      NONE_MERGED,
    ]);
  });

  it("見出しから始まる本文のマージされた PR は、言葉があっても並べない", () => {
    const body = "## What changed\n\nThe notice said Closes #7";
    expect(listedFor({ ...MERGED, number: 8, body })).toEqual([NONE_OPEN, NONE_MERGED]);
  });

  it("空の行、行の途中の「## 」と、行の頭の issue の番号は、見出しと取り違えない", () => {
    const body = "Renames `## Left`, as in\n#6.\n\nPart of #7";
    const listed = listedFor({ ...MERGED, number: 8, body });
    expect(listed).toEqual([
      NONE_OPEN,
      expect.stringMatching(/^=== Merged .*look on the default branch/),
      "#8 (Part of #7, by MEMBER) Fix it",
    ]);
  });

  it("PR は、探すものと出すものを、全部読む", () => {
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7");
    expect(shell.ran[0]).toContain("{number, title, body, author_association, state, merged_at}");
  });

  it("PR も渡せば、PR・レビューの本文・レビューのコメント・コミット・差分の一覧も、見出しの後に出す", () => {
    expect(record([], "7", "8")).toEqual({
      read: true,
      shown: [
        "gh api repos/{owner}/{repo}/pulls/8",
        "=== Issue #7",
        "gh api repos/{owner}/{repo}/issues/7",
        "gh api repos/{owner}/{repo}/issues/7/comments?per_page=100",
        "",
        "=== Pull request #8",
        "gh api repos/{owner}/{repo}/pulls/8",
        "gh api repos/{owner}/{repo}/issues/8/comments?per_page=100",
        "",
        "=== Reviews",
        "gh api repos/{owner}/{repo}/pulls/8/reviews?per_page=100",
        "=== Review comments",
        "gh api repos/{owner}/{repo}/pulls/8/comments?per_page=100",
        "=== Commits",
        "gh api repos/{owner}/{repo}/pulls/8/commits?per_page=100",
        "",
        "=== Files",
        "gh api repos/{owner}/{repo}/pulls/8/files?per_page=100",
      ],
    });
  });

  // gh は、項目の名前を間違えても失敗せず、null と出すため、頼み方を終わりまで比べる。一覧は、最後のページまで読む(--paginate)
  it("題・状態・本文・コメント等の、どの項目を出すかを決めていて、一覧は2ページ目以降も読む", () => {
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7", "8");
    const [, ...asked] = shell.ran.map((line) =>
      line.replace(/^gh api repos\/{owner}\/{repo}\//, ""),
    );
    const comments = String.raw`.[] | "--- \(.user.login) \(.created_at) \(.html_url):\n\(.body)\n"`;
    const state = 'if .merged then "merged" else .state end';
    expect(asked).toEqual([
      String.raw`issues/7 --jq "\(.title) [\(.state), opened \(.created_at)]\n\n\(.body // "")\n"`,
      `issues/7/comments?per_page=100 --paginate --jq ${comments}`,
      `pulls/8 --jq ${String.raw`"\(.title) [\(`}${state}${String.raw`)] \(.head.ref) into \(.base.ref)\n\n\(.body // "")\n"`}`,
      `issues/8/comments?per_page=100 --paginate --jq ${comments}`,
      String.raw`pulls/8/reviews?per_page=100 --paginate --jq .[] | select(.body != "") | "--- \(.user.login) [\(.state)]:\n\(.body)\n"`,
      String.raw`pulls/8/comments?per_page=100 --paginate --jq .[] | "\(.path):\(.line // .original_line) \(.user.login): \(.body)\n"`,
      String.raw`pulls/8/commits?per_page=100 --paginate --jq .[] | "\(.sha[0:7]) \(.commit.message | split("\n")[0])"`,
      "pulls/8/files?per_page=100 --paginate --jq .[].filename",
    ]);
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
    const issue = shell.ran.find((line) => line.includes("/issues/7 ")) ?? "";
    expect(record([issue], "7", "8")).toEqual({
      read: false,
      shown: [
        "gh api repos/{owner}/{repo}/pulls/8",
        "=== Issue #7",
        "gh api repos/{owner}/{repo}/issues/7",
      ],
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

  it("issue だけを渡せば、PR の記録は出さない", () => {
    const { code, shown: lines } = shown([], ["7"]);
    expect(code).toBe(0);
    expect(lines).toContain("gh api repos/{owner}/{repo}/issues/7");
    expect(lines).not.toContainEqual(expect.stringContaining("=== Pull request"));
  });

  it("issue と PR を渡せば、PR の記録も出す", () => {
    const { code, shown: lines } = shown([], ["7", "8"]);
    expect(code).toBe(0);
    expect(lines).toContain("=== Pull request #8");
    expect(lines).toContain("gh api repos/{owner}/{repo}/pulls/8/files?per_page=100");
  });

  it("gh が失敗すれば、1 で終わる", () => {
    const files =
      "gh api repos/{owner}/{repo}/pulls/8/files?per_page=100 --paginate --jq .[].filename";
    expect(shown([files], ["7", "8"]).code).toBe(1);
  });

  it("PR の一覧を読めなければ、「ない」とは出さず、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([]);
    readRecord(shell, () => {}, "7");
    const list = shell.ran[0] ?? "";
    expect(shown([list], ["7"])).toEqual({
      code: 1,
      shown: ["gh api repos/{owner}/{repo}/pulls?state=all&per_page=100"],
    });
    expect(console.error).toHaveBeenCalledWith(`failed: ${list}`);
  });

  it("コミットの数を読めなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const count = "gh api repos/{owner}/{repo}/pulls/8 --jq .commits";
    expect(shown([count], ["7", "8"]).code).toBe(1);
    expect(console.error).toHaveBeenCalledWith(`failed: ${count}`);
  });

  it.each([
    [[]],
    [["7", "8", "9"]],
    [["--pr", "8", "7"]],
    [["#7"]],
    [["7x"]],
    [["07"]],
    [["7", "#8"]],
  ])("引数が %j なら、何も読まずに、使い方を出して 2 で終わる", (args) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(shown([], args)).toEqual({ code: 2, shown: [] });
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("usage: node <skills>/work-issue/scripts/read-record.ts"),
    );
  });
});
