import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { startIn } from "../../working-rules/scripts/test/project.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { MAX_FOLDER_FILES } from "../../audit/scripts/code/code-files.ts";
import { readSource } from "../../working-rules/scripts/files.ts";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import { groupsForChanges, ITEMS_AT_A_TIME, titleOf } from "./choose.ts";
import { MAX_FILE_LINES, MAX_FUNCTION_LINES } from "./large-code.ts";
import { LARGE_CODE_ITEMS, main } from "./what-to-read.ts";

const PR = {
  base: { ref: "main", sha: "aaa", repo: { id: 1 } },
  head: { sha: "bbb", repo: { id: 1 } },
  user: { login: "someone", type: "User" },
  body: "why",
};
const DIFF = "git diff --no-relative --no-renames --name-only";
const TREE = "git ls-tree -r --full-tree --name-only -z";
const CRITERIA =
  "# Security\n\nWhat the words mean.\n\n## GitHub\n\nLook at [CI](../ci.yml).\n\n- **M9**: No workflow runs a stranger's code.\n- **M10**: b\n- **M11**: [audit: only for audits] d";
// 分けてあるほうのファイル。同じ番号の部分は、項目の数を増やさない
const PART = "# Meep\n\n## GitHub\n\n- **M10**: ours\n\n## Signing in\n\n- **M1**: c";
// どの変更にも当てる見出しと、答えを聞く見出し
const DOCS =
  "# Documents\n\n## Every change\n\nAll of them.\n\n- **W90**: e\n\n## How it reads\n\n- **W35**: f";
const ANSWERS = "security, GitHub: yes\nsecurity, Signing in: no, no password";
// 分けたほうのファイルの M10 と合わせて、「GitHub」だけで、1度に読む項目の上限になるもの。DOCS の項目を足すと、超える
const LONG = `# Security\n\n## GitHub\n\n${"- **M9**: a\n".repeat(ITEMS_AT_A_TIME - 1)}`;

const MANY = { criteria: LONG, answers: "security, GitHub: yes\nsecurity, Signing in: yes" };

interface Situation {
  paths?: string[];
  status?: string;
  // どの変わったファイルの中身にもなる。前と後
  sources?: { before: string; after: string };
  // リポジトリの全部のファイル。前と後
  trees?: { before: string[]; after: string[] };
  // 見出しへの答え
  answers?: string;
  criteria?: string;
  // もう1つの観点(sync)の中身
  sync?: string;
}

// parts は、ほかのスキルが足すもの
function run(args: string[], situation: Situation = {}, parts: string[] = []) {
  const {
    paths = ["a.yml"],
    status = "",
    sources,
    trees,
    answers = ANSWERS,
    criteria = CRITERIA,
    sync = "",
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
    [DIFF]: paths.map((path) => `${path}\0`).join(""),
  });
  const readFile = (path: string) => {
    if (path.startsWith("/git/")) return `read from ${path}`;
    if (path === "answers.txt") return answers;
    if (path.endsWith("/project/criteria/security.md")) return PART;
    if (path.endsWith("/skills/criteria/security.md")) return criteria;
    if (path.endsWith("/skills/criteria/docs.md")) return DOCS;
    // プロジェクトだけの観点
    if (path.endsWith("/project/criteria/sync.md")) return sync;
    // ほかの観点は、項目を持たない
    if (/\/skills\/criteria\/(?!nothing)\w+\.md$/.test(path)) return "";
    throw Object.assign(new Error(`no such file: ${path}`), { code: "ENOENT" });
  };
  vi.mocked(console.log).mockClear();
  const code = main(args, shell, readFile, "/work", () => parts);
  const printed = vi.mocked(console.log).mock.calls.join("\n");
  return { code, printed, ran: shell.ran };
}

const ANSWERED = ["--answers", "answers.txt"];
const HEADINGS = `- security, GitHub
  Look at [CI].
- security, Signing in`;
const pathsOf = (viewpoint: string) =>
  `criteria/${viewpoint}.md in <skills>/, in the folder parts/ of each skill that adds to it, and in .agents/project/, as far as they exist, with links that start from <skills>/criteria/`;
const DOCS_ITEMS = `=== docs: ${pathsOf("docs")}

=== docs, Every change
All of them.
- **W90**: e

=== docs, How it reads
- **W35**: f`;
const ITEMS = `Items of the criteria: 4
Read an entry, a device or a screen in an item as what comes nearest to it in this project.

${DOCS_ITEMS}

=== security: ${pathsOf("security")}
What the words mean.

=== security, GitHub
Look at [CI](../ci.yml).
- **M9**: No workflow runs a stranger's code.
- **M10**: b
  - ours`;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("比べるもの", () => {
  it("PR なら、GitHub の言う2つのコミットを取ってきて比べ、答える見出しを出す", () => {
    const { code, printed, ran } = run(["7"]);
    expect(code).toBe(0);
    expect(ran).toContain("git fetch -q origin refs/heads/main refs/pull/7/head");
    expect(ran).toContain("git merge-base aaa bbb");
    expect(printed).toMatch(
      /^Pull request #7 by someone, from inside\nDiff: git diff fff bbb\nHold for every change, so give no answer, and their items are printed with the others: docs, Every change; docs, How it reads\nHeadings of the criteria: 2\./,
    );
    expect(printed.endsWith(`\n${HEADINGS}`)).toBe(true);
  });

  it("答えを渡せば、同じ変更の、どの変更にも当てる項目と、関わる見出しの項目を出す", () => {
    const { code, printed } = run(["7", ...ANSWERED]);
    expect(code).toBe(0);
    expect(printed).toBe(
      `Pull request #7 by someone, from inside
Diff: git diff fff bbb
Headings for every change: docs, Every change; docs, How it reads
${ITEMS}`,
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

  it.each([[["7"]], [["7", ...ANSWERED]]])(
    "変更が長くしたものを、答える前にも後にも出す(引数が %j)",
    (args) => {
      const { printed } = run(args, { paths: ["src/a.ts"], sources });
      expect(printed).toContain(
        `Functions over ${MAX_FUNCTION_LINES} lines of code that the change adds or makes larger, which C6 under "refactoring, Size" is about:\n`,
      );
      expect(printed).toContain(FOUND);
    },
  );

  it("分けるときは、頼み方と、どの組にも出す", () => {
    const situation = { paths: ["src/a.ts"], sources, ...MANY };
    const printed = (...args: string[]) => run(["7", ...ANSWERED, ...args], situation).printed;
    expect(printed()).toContain(FOUND);
    expect(printed("--part", "every-change")).toContain(FOUND);
    expect(printed("--part", "criteria-1")).toContain(FOUND);
  });

  it("大きいファイルは、長い関数とは別に、当てる項目の名前と一緒に出す", () => {
    const statements = (lines: number) => "a;\n".repeat(lines);
    const { printed } = run(["7"], {
      paths: ["src/a.ts"],
      sources: { before: statements(MAX_FILE_LINES), after: statements(MAX_FILE_LINES + 1) },
    });
    expect(printed).toContain(
      `Files over ${MAX_FILE_LINES} lines of code that the change adds or makes larger, which C2 under "refactoring, Size" is about:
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
      `Folders over ${MAX_FOLDER_FILES} files, tests aside, that the change adds or makes larger, which A14 under "architecture, Where code sits" is about:
  ${MAX_FOLDER_FILES + 1} src (was ${MAX_FOLDER_FILES})
`,
    );
  });
});

// 番号や見出しが変わると、答える人は、大きいものがどの見出しに関わるかを、見つけられない
it.each(Object.values(LARGE_CODE_ITEMS))(
  "大きいものに当てる $number は、変更に当てる「$heading」にある",
  ({ number, heading }) => {
    const group = groupsForChanges(readSource).find((each) => titleOf(each) === heading);
    expect(group?.section.items.flatMap(numbersOf)).toContain(number);
  },
);

it("ファイルの名前に制御文字があっても、出力の行を増やさず、書き換えない", () => {
  const sources = { before: "", after: sourceOf(MAX_FUNCTION_LINES + 2) };
  const { printed } = run(["7"], { paths: ["src/a\rb.ts"], sources });
  expect(printed).toContain(`  "${MAX_FUNCTION_LINES + 2} src/a\\rb.ts:1 f (new)"\n`);
});

describe("分けるとき", () => {
  it("項目が多ければ、項目の代わりに、組ごとの頼み方を、同じ変更と同じ答えを指す引数で出す", () => {
    const { code, printed } = run(["7", ...ANSWERED], MANY);
    expect(code).toBe(0);
    const brief = (name: string) =>
      `Read ${join(import.meta.dirname, "../SKILL.md")} and follow it, from the folder /work, with these arguments: 7 --answers "/work/answers.txt" --part ${name}`;
    const UNOPENED = expect.stringMatching(/^Leave the file of answers unopened until .* step 3:/);
    const SAME_CHANGE = expect.stringContaining("`git diff fff bbb`");
    expect(printed.split("\n").slice(2)).toEqual([
      expect.stringContaining("Parts of the review: 3."),
      "",
      "=== every-change: 2 items of the criteria",
      brief("every-change"),
      UNOPENED,
      SAME_CHANGE,
      "",
      `=== criteria-1: ${ITEMS_AT_A_TIME} items of the criteria`,
      brief("criteria-1"),
      UNOPENED,
      SAME_CHANGE,
      "",
      "=== criteria-2: 1 items of the criteria",
      brief("criteria-2"),
      UNOPENED,
      SAME_CHANGE,
    ]);
  });

  it("--briefs なら、1つで足りる変更でも頼み方を出す。ブランチなら、頼み方にも --base を出す", () => {
    const { printed } = run(["--base", "next", ...ANSWERED, "--briefs"]);
    expect(printed).toContain("Parts of the review: 1.");
    expect(printed).toMatch(
      /with these arguments: --base next --answers "\/work\/answers\.txt" --part all\n.*\n.*`git diff fff ddd`/,
    );
  });

  it("--part なら、その組が見るものだけを出す", () => {
    const part = (name: string) => run(["7", ...ANSWERED, "--part", name], MANY).printed;
    expect(part("every-change")).toMatch(/\nItems of the criteria: 2\n/);
    expect(part("every-change").endsWith(`\n${DOCS_ITEMS}`)).toBe(true);
    expect(part("criteria-2")).toContain(
      "Headings for every change: another part's\nItems of the criteria: 1\n",
    );
  });

  it.each([
    ["分けた変更", MANY, 'no part "sync" here, only: every-change, criteria-1, criteria-2'],
    ["分けていない変更", {}, 'no part "sync" here, only: all'],
  ])("%sに、ない名前を渡せば、ある名前を出して 1 で終わる", (_, situation, message) => {
    expect(run(["7", ...ANSWERED, "--part", "sync"], situation).code).toBe(1);
    expect(console.error).toHaveBeenCalledWith(message);
  });
});

it("観点がいくつあっても、それぞれの初めに1度だけ、項目の言葉の意味を出す", () => {
  const sync = "# Sync\n\nWhat late means.\n\n## One\n\n- **S1**: a\n\n## Two\n\n- **S2**: b";
  const answers = `security, GitHub: yes\nsecurity, Signing in: yes\nsync, One: yes\nsync, Two: yes`;
  const { printed } = run(ANSWERED, { answers, sync });
  expect(printed.match(/^=== \w+(?=:)|^=== .*, .*|^What .*/gm)).toEqual([
    "=== docs",
    "=== docs, Every change",
    "=== docs, How it reads",
    "=== security",
    "What the words mean.",
    "=== security, GitHub",
    "=== security, Signing in",
    "=== sync",
    "What late means.",
    "=== sync, One",
    "=== sync, Two",
  ]);
});

it("答えの足りない見出しがあれば、項目を出さずに、その名前を出して 1 で終わる", () => {
  const answers = "security, GitHub: yes";
  expect(run(["7", ...ANSWERED], { answers })).toMatchObject({ code: 1, printed: "" });
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("security, Signing in"));
});

it("--decisions なら、PR の説明文か、変更した人が書いたファイルだけを出す", () => {
  expect(run(["7", "--decisions"])).toMatchObject({ code: 0, printed: "why" });
  const branch = run(["--base", "next", ...ANSWERED, "--part", "all", "--decisions"]);
  expect(branch).toMatchObject({ code: 0, printed: "read from /git/review-decisions.md" });
});

describe("変更を書く前", () => {
  it("--headings なら、答える見出しだけを出す。git にも GitHub にも聞かない", () => {
    const { code, ran, printed } = run(["--headings"]);
    expect({ code, ran }).toEqual({ code: 0, ran: [] });
    expect(printed).toMatch(/^Hold for every change, .*\nHeadings of the criteria: 2\./);
    // 答えを聞くと、答えたときに止まる
    expect(printed).not.toContain("- docs, ");
    expect(printed.endsWith(`\n${HEADINGS}`)).toBe(true);
  });

  it("答えだけを渡せば、関わる見出しの項目だけを出す。多くても分けない", () => {
    expect(run(ANSWERED)).toEqual({ code: 0, ran: [], printed: ITEMS });
    expect(run(ANSWERED, { criteria: LONG }).printed).toContain(
      `Items of the criteria: ${ITEMS_AT_A_TIME + 2}\n`,
    );
  });
});

describe("--viewpoint", () => {
  it("その観点の項目を全部、分かれている部分も1つにまとめて出す。git にも GitHub にも聞かない", () => {
    const { code, ran, printed } = run(["--viewpoint", "security"]);
    expect({ code, ran }).toEqual({ code: 0, ran: [] });
    expect(printed).toBe(
      `Items of the criteria: 4
Read an entry, a device or a screen in an item as what comes nearest to it in this project.

=== security: criteria/security.md in <skills>/, in the folder parts/ of each skill that adds to it, and in .agents/project/, as far as they exist, with links that start from <skills>/criteria/
What the words mean.

=== security, GitHub
Look at [CI](../ci.yml).
- **M9**: No workflow runs a stranger's code.
- **M10**: b
  - ours
- **M11**: [audit: only for audits] d

=== security, Signing in
- **M1**: c`,
    );
  });

  it("ない観点なら、理由を出して 1 で終わる", () => {
    expect(run(["--viewpoint", "nothing"])).toMatchObject({ code: 1, printed: "" });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("nothing.md"));
  });
});

it.each([
  [["--headings", "7"]],
  [["--headings", ...ANSWERED]],
  [["--viewpoint", "security", "--briefs"]],
  [["--viewpoint", "security", "7"]],
  [[...ANSWERED, "--briefs"]],
  [["--briefs"]],
  [[]],
  [["seven"]],
  [["7x"]],
  [["7", "8"]],
  [["7", "--base", "main"]],
  [["--unknown"]],
  [["7", "--briefs"]],
  [["7", "--part", "all"]],
  [["7", ...ANSWERED, "--briefs", "--part", "all"]],
])("引数が %j なら、何も動かさずに、使い方を出して終わる", (args) => {
  const { code, ran } = run(args);
  expect({ code, ran }).toEqual({ code: WRONG_ARGS, ran: [] });
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});

it.each([
  [
    ["--viewpoint", "security"],
    ["audit/SKILL.md", "audit-security/SKILL.md", "audit-security/left-out.md"],
  ],
  [["--headings"], ["work-issue/SKILL.md"]],
  [ANSWERED, ["work-issue/SKILL.md"]],
  [["7"], ["review-pr/SKILL.md"]],
  [["--decisions", "7"], []],
])("%j なら、ほかのスキルが %j に足すページを、初めに挙げる", (args, pages) => {
  const files = ["audit", "audit-security", "audit-security/left-out", "work-issue", "review-pr"];
  const top = startIn(Object.fromEntries(files.map((file) => [`parts/${file}.md`, ""])));
  const { code, printed } = run(args, {}, [join(top, "parts")]);
  expect(code).toBe(0);
  expect(printed.match(/^Read .* together with .*$/gm) ?? []).toEqual(
    pages.map(
      (page) =>
        `Read ${top}/parts/${page.replace("/SKILL.md", ".md")} together with <skills>/${page}`,
    ),
  );
});
