import { describe, expect, it } from "vitest";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import {
  changedCode,
  changedFiles,
  expectedFiles,
  type Commits,
  diffSize,
  foldersAround,
  fromBranch,
  fromPullRequest,
  readDecisions,
} from "./change.ts";

const COMMITS: Commits = ["aaa", "bbb"];
const DIFF = "git diff --no-relative --no-ext-diff --no-textconv --no-color";
const LIST = `${DIFF} --no-renames --name-only -z`;
const listOf = (...paths: string[]) => paths.map((path) => `${path}\0`).join("");

describe("fromPullRequest", () => {
  const FETCH = "git fetch -q origin refs/heads/next refs/pull/7/head";
  const inside = {
    base: { ref: "next", sha: "base", repo: { id: 1 } },
    head: { sha: "head", repo: { id: 1 } },
    user: { login: "someone", type: "User" },
  };
  const fork = { sha: "head", repo: { id: 2 } };
  const deletedFork = { sha: "head", repo: null };
  const bot = { login: "dependabot[bot]", type: "Bot" };
  const read = (pr: object, fails: string[] = []) => {
    const shell = fakeShell(fails, {
      "gh api repos/{owner}/{repo}/pulls/7": JSON.stringify(pr),
      "git merge-base": "fork",
    });
    return { change: fromPullRequest(shell, "7"), ran: shell.ran };
  };

  it("分かれたところと、PR の最後のコミットを返す。どちらも先に取ってくる", () => {
    const { change, ran } = read(inside);
    expect(change).toEqual({
      commits: ["fork", "head"],
      origin: "Pull request #7 by someone, from inside",
    });
    expect(ran).toEqual(["gh api repos/{owner}/{repo}/pulls/7", FETCH, "git merge-base base head"]);
  });

  it.each([
    ["別のリポジトリからの PR", { ...inside, head: fork }],
    ["今は消された、別のリポジトリからの PR", { ...inside, head: deletedFork }],
    ["ボットの PR", { ...inside, user: bot }],
    ["別のリポジトリからの、ボットの PR", { ...inside, head: fork, user: bot }],
  ])("%sは、外からのものだと知らせる", (_, pr) => {
    expect(read(pr).change.origin).toContain("from OUTSIDE");
  });

  it("ほかの取り寄せと重なって失敗しても、もう1度取り寄せて読む", () => {
    expect(read(inside, [FETCH]).change.commits).toEqual(["fork", "head"]);
  });

  it.each([
    ["取ってこられない", FETCH, "`origin`"],
    ["分かれたところがない", "git merge-base base head", "--unshallow"],
  ])("%sなら、git の言葉に、考えられるわけを添えて投げる", (_, command, hint) => {
    expect(() => read(inside, [command, command])).toThrow(
      new RegExp(`^failed: ${command}\\n.*${hint}`),
    );
  });
});

describe("fromBranch", () => {
  const ORIGIN = "git rev-parse --verify origin/next";
  const read = (fails: string[] = [], status = "", known = "fork") =>
    fromBranch(
      fakeShell(fails, {
        "git status --porcelain --untracked-files=normal": status,
        [ORIGIN]: "base",
        "git rev-parse --verify HEAD": "head",
        "git merge-base base head": "fork",
        "git merge-base --fork-point origin/next HEAD": known,
      }),
      "next",
    );

  it("origin のブランチから分かれたところと、今のコミットを返す", () => {
    expect(read().commits).toEqual(["fork", "head"]);
  });

  it("base が書き換えられていれば、載せ直すスクリプトを添えて投げる", () => {
    expect(() => read([], "", "old")).toThrow(/origin\/next was rewritten.*squash\.ts$/);
  });

  it("書き換えられたかどうか分からなければ、止めない", () => {
    expect(read([], "", "").commits).toEqual(["fork", "head"]);
  });

  it("コミットしていない変更があれば投げる", () => {
    expect(() => read([], " M a.ts")).toThrow("uncommitted changes");
  });

  it("origin にブランチがなければ、git の言葉に、考えられるわけを添えて投げる", () => {
    expect(() => read([ORIGIN])).toThrow(/^failed: .*\n.*`origin`/);
  });
});

describe("readDecisions", () => {
  const shell = fakeShell([], {
    "git rev-parse --git-path": "/git/review-decisions.md",
    "gh api repos/{owner}/{repo}/pulls/6": '{"body":null}',
    "gh api repos/{owner}/{repo}/pulls/7": '{"body":"\\n"}',
    "gh api repos/{owner}/{repo}/pulls/8": '{"body":"why"}',
  });
  const missing = () => {
    throw Object.assign(new Error("no such file"), { code: "ENOENT" });
  };

  it("書いてあるファイルが読めなければ、書いていないとは言わず、そのわけを投げる", () => {
    const denied = () => {
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    };
    expect(() => readDecisions(shell, denied)).toThrow("denied");
  });

  it("PR の説明文を返す", () => {
    expect(readDecisions(shell, missing, "8")).toBe("why");
  });

  it.each([
    ["ファイルがない", missing, undefined, "/git/review-decisions.md"],
    ["ファイルが空", () => " \n", undefined, "/git/review-decisions.md"],
    ["PR の説明文がない", missing, "6", "the description of #6"],
    ["PR の説明文が空", missing, "7", "the description of #7"],
  ])("%sなら、何も書いていないことと、読んだ場所を投げる", (_, readFile, pr, place) => {
    expect(() => readDecisions(shell, readFile, pr)).toThrow(
      `the author wrote down no decisions in ${place}`,
    );
  });
});

describe("changedFiles", () => {
  const linesOf = (path: string, ...lines: string[]) => {
    const patch = [`--- a/${path}`, `+++ b/${path}`, "@@ -1 +1 @@", ...lines].join("\n");
    const shell = fakeShell([], { [LIST]: listOf(path), [DIFF]: patch });
    return changedFiles(shell, COMMITS)[0].lines;
  };

  it("変わったファイルごとに、足した行と消した行を、変わったところ全部から返す。差分の見出しと @@ の行は入れない", () => {
    const lines = ["-  old", "+  new", "@@ -9 +9 @@", "---last"];
    expect(linesOf("a.ts", ...lines)).toEqual(["  old", "  new", "--last"]);
  });

  it("コメントだけの行は入れない。行の途中のコメントと // は残す", () => {
    const comments = ["+  // a", "+/* a */", "+ * a", "+  <!-- a -->"];
    const code = ['+go("https://a.example");', "+a(); // b"];
    expect(linesOf("a.ts", ...comments, ...code)).toEqual(code.map((line) => line.slice(1)));
  });

  it("文書と CSS では、* で始まる行も返す", () => {
    expect(linesOf("a.css", "+*:focus {}")).toEqual(["*:focus {}"]);
    expect(linesOf("a.md", "+* `npm ci`")).toEqual(["* `npm ci`"]);
  });

  it("名前に記号や空白のあるファイルも、そのファイルだけの差分を読む。コードは、いつも文字として読む", () => {
    const shell = fakeShell([], { [LIST]: listOf("a [1]*.ts", "b.png") });
    changedFiles(shell, COMMITS);
    expect(shell.ran).toEqual([
      `${LIST} aaa bbb`,
      `${DIFF} --no-renames -U0 --text aaa bbb -- :(literal,top)a [1]*.ts`,
      `${DIFF} --no-renames -U0 aaa bbb -- :(literal,top)b.png`,
    ]);
  });
});

describe("changedCode", () => {
  it("足したファイルは前から、消したファイルは後から読まない", () => {
    const shell = fakeShell([], {
      [`${LIST} --diff-filter=a aaa bbb`]: listOf("gone.ts", "kept.svelte"),
      [`${LIST} --diff-filter=d aaa bbb`]: listOf("kept.svelte", "new.ts"),
      "git show aaa:": "before",
      "git show bbb:": "after",
    });
    expect(changedCode(shell, COMMITS)).toEqual({
      before: [
        { path: "gone.ts", source: "before" },
        { path: "kept.svelte", source: "before" },
      ],
      after: [
        { path: "kept.svelte", source: "after" },
        { path: "new.ts", source: "after" },
      ],
    });
  });

  it("テスト・型だけのもの・コードでないものは、読まない", () => {
    const others = listOf("a.test.ts", "test/a.ts", "a.d.ts", "README.md");
    expect(changedCode(fakeShell([], { [LIST]: others }), COMMITS)).toEqual({
      before: [],
      after: [],
    });
  });
});

it("foldersAround は、変わらなかったファイルも入れて、前と後のフォルダを数える", () => {
  const TREE = "git ls-tree -r --full-tree --name-only -z";
  const shell = fakeShell([], {
    [`${TREE} aaa`]: listOf("src/a.ts", "README.md"),
    [`${TREE} bbb`]: listOf("src/a.ts", "src/b.ts", "README.md"),
  });
  expect(foldersAround(shell, COMMITS)).toEqual({
    before: [{ path: "src", files: 1 }],
    after: [{ path: "src", files: 2 }],
  });
});

it("diffSize は、道具が書いたファイルを除いた差分の文字数を返す", () => {
  const generated = ":(top,exclude)package-lock.json :(top,exclude)migrations/meta";
  const shell = fakeShell([], {
    [`${DIFF} --find-renames -U3 aaa bbb -- :(top) ${generated}`]: "12345",
  });
  expect(diffSize(shell, COMMITS)).toBe(5);
});

describe("expectedFiles", () => {
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });

  it("今ある行の全部を、コメントの行を除いて返す", () => {
    const readFile = () => "const a = 1;\n// onclick\nb();";
    expect(expectedFiles(readFile, ["src/a.ts"])).toEqual([
      { path: "src/a.ts", lines: ["const a = 1;", "b();"] },
    ]);
  });

  it("まだないファイルは、行を決めずに返す", () => {
    const readFile = () => {
      throw missing;
    };
    expect(expectedFiles(readFile, ["src/new.ts"])).toEqual([{ path: "src/new.ts" }]);
  });

  it.each(["/work/src/a.ts", "./src/a.ts", "../a.ts", "src//a.ts"])(
    "git の書き方でない道のり(%s)は、項目を黙って減らさずに投げる",
    (path) => {
      expect(() => expectedFiles(() => "", [path])).toThrow("from the repository's root");
    },
  );
});
