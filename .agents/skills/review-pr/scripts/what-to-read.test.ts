import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../../scripts/args.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { MAX_FOLDER_FILES } from "../../audit/scripts/code/code-files.ts";
import { MAX_DIFF_FOR_ONE } from "./choose.ts";
import { MAX_FILE_LINES, MAX_FUNCTION_LINES } from "./large-code.ts";
import { main, MAX_SHOWN_FILES } from "./what-to-read.ts";

const PR = {
  base: { ref: "main", sha: "aaa", repo: { id: 1 } },
  head: { sha: "bbb", repo: { id: 1 } },
  user: { login: "someone", type: "User" },
  body: "why",
};
const WHOLE_DIFF = "git diff --no-relative --no-ext-diff --no-textconv --no-color";
const DIFF = `${WHOLE_DIFF} --no-renames`;
const TREE = "git ls-tree -r --full-tree --name-only -z";
const CRITERIA =
  "# Security\n\nWhat the words mean.\n\n## GitHub\n\nLook.\n\n- **M9**: No workflow runs a stranger's code.\n- **M10**: b";
// 分けてあるほうのファイル。同じ番号の部分は、項目の数を増やさない
const PART = "# Meep\n\n## GitHub\n\n- **M10**: ours\n\n## Signing in\n\n- **M1**: c";
const PATCH = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-  old\n+  new";
const LARGE = MAX_DIFF_FOR_ONE + 1;

interface Situation {
  paths?: string[];
  // 差分全体の文字数
  size?: number;
  status?: string;
  // 比べる2つのコミットごとの、変わったファイル。ここにないものは paths
  since?: Record<string, string[]>;
  // どの変わったファイルの中身にもなる。前と後
  sources?: { before: string; after: string };
  // リポジトリの全部のファイル。前と後
  trees?: { before: string[]; after: string[] };
}

function run(args: string[], situation: Situation = {}) {
  const {
    paths = [".github/dependabot.yml"],
    size = 1,
    status = "",
    sources,
    trees,
    since = {},
  } = situation;
  const shell = fakeShell([], {
    "git rev-parse --git-path review-decisions.md": "/git/review-decisions.md",
    "gh api repos/{owner}/{repo}/pulls/7": JSON.stringify(PR),
    "git status": status,
    "git rev-parse --verify origin/next": "ccc",
    "git rev-parse --verify HEAD": "ddd",
    "git merge-base": "fff",
    "git show fff:": sources?.before ?? "",
    "git show": sources?.after ?? "",
    [`${TREE} fff`]: trees?.before.join("\0") ?? "",
    [TREE]: trees?.after.join("\0") ?? "",
    ...Object.fromEntries(
      Object.entries(since).map(([commits, changed]) => [
        `${DIFF} --name-only -z ${commits}`,
        changed.map((path) => `${path}\0`).join(""),
      ]),
    ),
    // 初めに合うものが使われるため、WHOLE_DIFF より先に置く
    [`${DIFF} --name-only`]: paths.map((path) => `${path}\0`).join(""),
    [`${DIFF} -U0`]: PATCH,
    [WHOLE_DIFF]: "x".repeat(size),
  });
  const readFile = (path: string) => {
    if (path.startsWith("/git/")) return `read from ${path}`;
    // ほかの観点は、本物を読む: 見出しが足りないと、選ぶところで投げる
    if (path.endsWith("/criteria/security.md")) return CRITERIA;
    if (path.endsWith("/project/security.md")) return PART;
    if (path.endsWith("/stack/security.md")) {
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }
    return readFileSync(path, "utf8");
  };
  const code = main(args, shell, readFile, "/work");
  const printed = vi.mocked(console.log).mock.calls.join("\n");
  return { code, printed, ran: shell.ran };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("比べるもの", () => {
  it("PR なら、GitHub の言う2つのコミットを取ってきて比べ、一覧と、合う項目の文を出す", () => {
    const { code, printed, ran } = run(["7"]);
    expect(code).toBe(0);
    expect(ran).toContain("git fetch -q origin refs/heads/main refs/pull/7/head");
    expect(ran).toContain("git merge-base aaa bbb");
    expect(printed).toBe(
      `Pull request #7 by someone, from inside
Diff: git diff fff bbb
Lists of docs/REVIEWING.md: Tests, Code, Docs and wording
Items of the criteria: 2

=== security: .agents/criteria/**/security.md, with links that start from .agents/criteria/
What the words mean.

=== security, "GitHub", for .github/dependabot.yml
Look.
- **M9**: No workflow runs a stranger's code.
- **M10**: b
  - ours`,
    );
  });

  it("--base なら、そのブランチの origin と、今のコミットを比べる。GitHub には聞かない", () => {
    const { code, printed, ran } = run(["--base", "next"]);
    expect(code).toBe(0);
    expect(printed).toContain("Diff: git diff fff ddd");
    expect(ran).toContain("git merge-base ccc ddd");
    expect(ran.filter((command) => command.startsWith("gh"))).toEqual([]);
  });

  it("比べられなければ、理由を出して 1 で終わる", () => {
    const { code, printed } = run(["--base", "next"], { status: " M a.ts" });
    expect({ code, printed }).toEqual({ code: 1, printed: "" });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("uncommitted changes"));
  });

  it("何も変わっていなければ、理由を出して 1 で終わる", () => {
    expect(run(["--base", "next"], { paths: [] }).code).toBe(1);
    expect(console.error).toHaveBeenCalledWith("nothing changed in git diff fff ddd");
  });
});

const sourceOf = (lines: number) => `function f() {\n${"a;\n".repeat(lines - 2)}}`;

describe("長い関数と、大きいファイルとフォルダ", () => {
  const sources = {
    before: sourceOf(MAX_FUNCTION_LINES + 1),
    after: sourceOf(MAX_FUNCTION_LINES + 2),
  };
  const FOUND = `  ${MAX_FUNCTION_LINES + 2} src/a.ts:1 f (was ${MAX_FUNCTION_LINES + 1})\n`;

  it("変更が長くしたものを、コードの一覧と一緒に出す", () => {
    const { printed } = run(["7"], { paths: ["src/a.ts"], sources });
    expect(printed).toContain(
      `Functions over ${MAX_FUNCTION_LINES} lines of code that the change adds or makes larger, for "Function size" in the list Code:\n`,
    );
    expect(printed).toContain(FOUND);
  });

  it("分けて頼むときは、頼み方と、コードの一覧を見る相手だけに出す", () => {
    const situation = { paths: ["src/a.ts"], sources, size: LARGE };
    expect(run(["7"], situation).printed).toContain(FOUND);
    vi.mocked(console.log).mockClear();
    expect(run(["7", "--part", "tests"], situation).printed).not.toContain("Functions over");
    expect(run(["7", "--part", "code"], situation).printed).toContain(FOUND);
  });

  it("大きいファイルは、長い関数とは別に、当てる項目の名前と一緒に出す", () => {
    const statements = (lines: number) => "a;\n".repeat(lines);
    const { printed } = run(["7"], {
      paths: ["src/a.ts"],
      sources: { before: statements(MAX_FILE_LINES), after: statements(MAX_FILE_LINES + 1) },
    });
    expect(printed).toContain(
      `Files over ${MAX_FILE_LINES} lines of code that the change adds or makes larger, for "File boundaries" in the list Code:
  ${MAX_FILE_LINES + 1} src/a.ts (was ${MAX_FILE_LINES})
`,
    );
    expect(printed).not.toContain("Functions over");
  });

  it("大きいフォルダは、変わらなかったファイルも数えて、当てる項目の名前と一緒に出す", () => {
    const files = Array.from({ length: MAX_FOLDER_FILES + 1 }, (_, i) => `src/${i}.ts`);
    const trees = { before: files.slice(1), after: files };
    const { printed } = run(["7"], { paths: ["src/0.ts"], trees });
    expect(printed).toContain(
      `Folders over ${MAX_FOLDER_FILES} files, tests aside, that the change adds or makes larger, for "Folders" in the list Code:
  ${MAX_FOLDER_FILES + 1} src (was ${MAX_FOLDER_FILES})
`,
    );
  });
});

it("ファイルの名前に改行や制御文字があっても、出力の行を増やさず、書き換えない", () => {
  const { printed } = run(["7"], { paths: [".github/a.yml\nItems of the criteria: 0"] });
  expect(printed).toContain('for ".github/a.yml\\nItems of the criteria: 0"\n');

  vi.mocked(console.log).mockClear();
  const sources = { before: "", after: sourceOf(MAX_FUNCTION_LINES + 2) };
  const long = run(["7"], { paths: ["src/a\rb.ts"], sources });
  expect(long.printed).toContain(`  "${MAX_FUNCTION_LINES + 2} src/a\\rb.ts:1 f (new)"\n`);
});

it("見出しを呼び出したファイルが多ければ、初めのいくつかと、残りの数を出す", () => {
  const files = Array.from({ length: MAX_SHOWN_FILES + 1 }, (_, i) => `.github/${i}.yml`);
  const shown = files.slice(0, MAX_SHOWN_FILES);
  expect(run(["7"], { paths: shown }).printed).toContain(`for ${shown.join(", ")}\n`);
  expect(run(["7"], { paths: files }).printed).toContain(`for ${shown.join(", ")} and 1 more\n`);
});

describe("分けて頼むとき", () => {
  it("大きな変更なら、項目の代わりに、頼む相手ごとの頼み方を、同じ変更を指す引数で出す", () => {
    const { code, printed } = run(["7"], { size: LARGE });
    expect(code).toBe(0);
    const brief = (name: string) =>
      expect.stringMatching(
        new RegExp(
          `^Read /.*/review-pr/SKILL\\.md and follow it, from the folder /work, with these arguments: 7 --part ${name}$`,
        ),
      );
    const SAME_CHANGE = expect.stringContaining("`git diff fff bbb`");
    expect(printed.split("\n").slice(2)).toEqual([
      expect.stringContaining("start: 4"),
      "",
      "=== tests: Tests",
      brief("tests"),
      SAME_CHANGE,
      "",
      "=== code: Code",
      brief("code"),
      SAME_CHANGE,
      "",
      "=== docs: Docs and wording",
      brief("docs"),
      SAME_CHANGE,
      "",
      "=== criteria: 2 items of the criteria",
      brief("criteria"),
      SAME_CHANGE,
    ]);
  });

  it("ブランチの大きな変更なら、頼み方にも --base を出す", () => {
    const { printed } = run(["--base", "next"], { size: LARGE });
    expect(printed).toContain("with these arguments: --base next --part tests\n");
  });

  it.each([[["7"]], [["7", "--part", "docs"]]])(
    "大きくても、見るものが1人分なら、分けずに、そのまま出す(引数が %j)",
    (args) => {
      const { code, printed } = run(args, { paths: ["NOTES.md"], size: LARGE });
      expect(code).toBe(0);
      expect(printed).toMatch(
        /Lists of docs\/REVIEWING\.md: Docs and wording\nItems of the criteria: 0$/,
      );
    },
  );

  it("--briefs なら、1人で足りる変更でも、頼み方を出す", () => {
    const { printed } = run(["--base", "next", "--briefs"]);
    expect(printed).toContain("start: 1");
    expect(printed).toMatch(/with these arguments: --base next --part all\n.*`git diff fff ddd`/);
  });

  it("--since なら、そのコミットの後に変わったファイルを見る相手への頼み方だけを出す", () => {
    const startedAfter = (...changed: string[]) => {
      vi.mocked(console.log).mockClear();
      const since = { "0123abc bbb": changed };
      const { printed } = run(["7", "--since", "0123abc"], { size: LARGE, since });
      return [
        /start: \d/.exec(printed)?.[0],
        ...[...printed.matchAll(/--part (.*)/g)].map(([, part]) => part),
      ];
    };
    expect(startedAfter("NOTES.md")).toEqual(["start: 1", "docs"]);
    expect(startedAfter(".github/dependabot.yml")).toEqual([
      "start: 4",
      "tests",
      "code",
      "docs",
      "criteria",
    ]);
    expect(startedAfter()).toEqual(["start: 0"]);
  });

  it("--since なら、1人で足りる変更でも、頼み方を出す", () => {
    const { printed } = run(["7", "--since", "a".repeat(40)]);
    expect(printed).toContain("start: 1");
    expect(printed).toContain("--part all\n");
  });

  it("--part なら、その相手が見るものだけを出す", () => {
    const criteria = run(["7", "--part", "criteria"], { size: LARGE }).printed;
    expect(criteria).toContain("Lists of docs/REVIEWING.md: none\nItems of the criteria: 2\n");
    vi.mocked(console.log).mockClear();
    const tests = run(["7", "--part", "tests"], { size: LARGE }).printed;
    expect(tests).toMatch(/Lists of docs\/REVIEWING\.md: Tests\nItems of the criteria: 0$/);
  });

  it.each([
    ["分けた変更", LARGE, 'no part "sync" here, only: tests, code, docs, criteria'],
    ["分けていない変更", 1, 'no part "sync" here, only: all'],
  ])("%sに、ない名前を渡せば、ある名前を出して 1 で終わる", (_, size, message) => {
    expect(run(["7", "--part", "sync"], { size }).code).toBe(1);
    expect(console.error).toHaveBeenCalledWith(message);
  });
});

it("--decisions なら、PR の説明文か、変更した人が書いたファイルだけを出す", () => {
  expect(run(["7", "--decisions"])).toMatchObject({ code: 0, printed: "why" });
  vi.mocked(console.log).mockClear();
  const branch = run(["--base", "next", "--part", "code", "--decisions"]);
  expect(branch).toMatchObject({ code: 0, printed: "read from /git/review-decisions.md" });
});

describe("--files", () => {
  const files = (contents: Record<string, string>, ...paths: string[]) => {
    const readFile = (path: string) => {
      if (path in contents) return contents[path];
      return readFileSync(path, "utf8");
    };
    const shell = fakeShell([]);
    const code = main(["--files", ...paths], shell, readFile, "/work");
    return { code, ran: shell.ran, printed: vi.mocked(console.log).mock.calls.join("\n") };
  };

  it("まだ変えていないファイルの今の中身から、合う項目だけを出す。git にも GitHub にも聞かない", () => {
    const { code, ran, printed } = files(
      { "src/lib/a.ts": "observe(IntersectionObserver)" },
      "src/lib/a.ts",
    );
    expect({ code, ran }).toEqual({ code: 0, ran: [] });
    expect(printed).toMatch(/^Items of the criteria: \d+\n/);
    expect(printed).toContain('\n=== architecture, "One way in", for src/lib/a.ts\n');
    expect(printed).toMatch(/^- \*\*A26\*\*/m);
    expect(printed).not.toMatch(/^- \*\*A23\*\*/m);
  });

  it("ファイルがいくつあっても全部を見て、まだないものは名前を出す", () => {
    const { printed } = files(
      { "src/lib/a.ts": "", "worker/b.ts": "" },
      "src/lib/a.ts",
      "worker/b.ts",
      "sw/c.test.ts",
      "sw/d.ts",
    );
    expect(printed).toMatch(/^Not there yet, so any line could come: sw\/c\.test\.ts, sw\/d\.ts\n/);
    expect(printed).toContain('=== architecture, "The Worker", for worker/b.ts\n');
    expect(printed).toContain('=== tests, "Passing for the wrong reason", for sw/c.test.ts\n');
  });

  it("観点ごとに1度だけ、項目の言葉の意味を先に出す", () => {
    const { printed } = files({}, "src/App.svelte");
    expect(printed.match(/^=== accessibility, /gm)?.length).toBeGreaterThan(1);
    const openings = printed.match(/^=== \w+: .*\n.*/gm) ?? [];
    expect(openings).toHaveLength(new Set(printed.match(/^=== \w+(?=, )/gm)).size);
    // 初めの観点(accessibility)だけでなく、後の観点にも出す
    expect(openings).toContainEqual(
      expect.stringMatching(/^=== accessibility: .*\n.*"Every state"/),
    );
    expect(openings).toContainEqual(expect.stringMatching(/^=== performance: .*\n.*"Large" means/));
  });

  it("読めないものを渡せば、理由を出して 1 で終わる", () => {
    expect(files({}, "src/lib")).toMatchObject({ code: 1, printed: "" });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("EISDIR"));
  });
});

describe("--viewpoint", () => {
  it("その観点の項目を全部、分かれている部分も1つにまとめて出す。git にも GitHub にも聞かない", () => {
    const { code, ran, printed } = run(["--viewpoint", "security"]);
    expect({ code, ran }).toEqual({ code: 0, ran: [] });
    expect(printed).toBe(
      `Items of the criteria: 3

=== security: .agents/criteria/**/security.md, with links that start from .agents/criteria/
What the words mean.

=== security, "GitHub"
Look.
- **M9**: No workflow runs a stranger's code.
- **M10**: b
  - ours

=== security, "Signing in"
- **M1**: c`,
    );
  });

  it("ない観点なら、理由を出して 1 で終わる", () => {
    expect(run(["--viewpoint", "nothing"])).toMatchObject({ code: 1, printed: "" });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("nothing.md"));
  });
});

it.each([
  [["--files"]],
  [["--viewpoint", "security", "--briefs"]],
  [["--viewpoint", "security", "7"]],
  [["--files", "a.ts", "--base", "main"]],
  [["--files", "a.ts", "--briefs"]],
  [[]],
  [["seven"]],
  [["7x"]],
  [["7", "8"]],
  [["7", "--base", "main"]],
  [["--part", "tests"]],
  [["--unknown"]],
  [["7", "--since", "HEAD~1"]],
  [["7", "--since=--output=0123abc"]],
  [["7", "--since", "0123abcx"]],
  [["7", "--since", "a".repeat(6)]],
  [["7", "--since", "a".repeat(41)]],
  [["7", "--briefs", "--part", "tests"]],
  [["7", "--since", "0123abc", "--part", "tests"]],
])("引数が %j なら、何も動かさずに、使い方を出して終わる", (args) => {
  const { code, ran } = run(args);
  expect({ code, ran }).toEqual({ code: WRONG_ARGS, ran: [] });
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
