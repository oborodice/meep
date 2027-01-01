import { beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "./find-issues.ts";
import { fakeShell } from "./test/fake-shell.ts";

const ISSUES = "gh api repos/{owner}/{repo}/issues?";
const COMMENTS = "gh api repos/{owner}/{repo}/issues/comments?";

function issue(number: number, title: string, rest: object = {}) {
  return {
    number,
    title,
    body: null,
    state: "open",
    state_reason: null,
    author_association: "MEMBER",
    pull_request: null,
    ...rest,
  };
}

const comment = (number: number, body: string) => ({
  issue_url: `https://api.github.com/repos/o/r/issues/${number}`,
  body,
});

const lines = (items: object[]) => items.map((item) => JSON.stringify(item)).join("\n");

// GitHub にある issue とコメントを決めて動かし、終わりの番号と、出した行を返す
function run(args: string[], issues: object[], comments: object[] = []) {
  const shell = fakeShell([], { [ISSUES]: lines(issues), [COMMENTS]: lines(comments) });
  const code = main(args, shell);
  return { code, shown: vi.mocked(console.log).mock.calls.map(([line]) => line) };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("語を渡す", () => {
  it("語のどれかを持つものだけを、当たった語の多い順に、当たった語と出す", () => {
    const issues = [
      issue(3, "Rename a category"),
      issue(2, "Something else"),
      issue(1, "Leaving a category's field undoes a rename"),
    ];
    expect(run(["category", "field", "blur", "rename"], issues)).toEqual({
      code: 0,
      shown: [
        "#1 (open, by MEMBER) Leaving a category's field undoes a rename [category, field, rename]",
        "#3 (open, by MEMBER) Rename a category [category, rename]",
      ],
    });
  });

  it("本文と、そのもののコメントからも探す", () => {
    const issues = [issue(12, "a", { body: "It says blur." }), issue(11, "b"), issue(1, "c")];
    const comments = ["first", "The blur event", "last"].map((body) => comment(11, body));
    expect(run(["blur"], issues, comments).shown).toEqual([
      "#12 (open, by MEMBER) a [blur]",
      "#11 (open, by MEMBER) b [blur]",
    ]);
  });

  it("大文字と小文字を区別しない", () => {
    expect(run(["readRECORD"], [issue(1, "ReadRecord stops")]).shown).toEqual([
      "#1 (open, by MEMBER) ReadRecord stops [readrecord]",
    ]);
  });

  it("空白のある引数は、1つの続きとして探す(空白の数と、改行かどうかは区別しない)", () => {
    const issues = [
      issue(2, "Sign the build in CI"),
      issue(1, "a", { body: "People who sign\r\nin again" }),
    ];
    expect(run([" sign  in "], issues).shown).toEqual(["#1 (open, by MEMBER) a [sign in]"]);
  });

  it("題・本文・コメントの境目をまたぐ続きは、見つけない", () => {
    const issues = [issue(1, "Why people sign", { body: "In CI, go dark" })];
    const comments = [comment(1, "Mode"), comment(1, "sign"), comment(1, "in")];
    expect(run(["sign in", "dark mode", "in"], issues, comments).shown).toEqual([
      "#1 (open, by MEMBER) Why people sign [in]",
    ]);
  });

  it("空の語は、ないものとして扱う", () => {
    const issues = [issue(2, "A field"), issue(1, "a")];
    expect(run(["", " ", "field"], issues).shown).toEqual(["#2 (open, by MEMBER) A field [field]"]);
  });

  it("同じ語は、1度だけ数える", () => {
    expect(run(["field", "Field"], [issue(1, "A field")]).shown).toEqual([
      "#1 (open, by MEMBER) A field [field]",
    ]);
  });

  it("検索の条件や記号に見える語も、書かれたとおりの字として探す", () => {
    const issues = [issue(2, "Any title"), issue(1, 'Search with "is:open"')];
    expect(run(["is:open", '"', ".*"], issues).shown).toEqual([
      '#1 (open, by MEMBER) Search with "is:open" [is:open, "]',
    ]);
  });

  it("どの語もなければ、何を探したかと出す", () => {
    expect(run(["blur", "sign in"], [issue(1, "a")])).toEqual({
      code: 0,
      shown: ['No issue or open pull request holds "blur" or "sign in".'],
    });
  });
});

describe("語を渡さない", () => {
  it("閉じた PR のほかの全部を、状態と、書いた人のリポジトリとの関わりを付けて出す", () => {
    const issues = [
      issue(5, "e", { pull_request: {}, state: "closed" }),
      issue(4, "d", { pull_request: {} }),
      issue(3, "c", { state_reason: "reopened", author_association: "NONE" }),
      issue(2, "b", { state: "closed", state_reason: "not_planned" }),
      issue(1, "a", { state: "closed" }),
    ];
    expect(run([], issues)).toEqual({
      code: 0,
      shown: [
        "#4 (pull request, open, by MEMBER) d",
        "#3 (open, by NONE) c",
        "#2 (not_planned, by MEMBER) b",
        "#1 (closed, by MEMBER) a",
      ],
    });
  });
});

it("閉じた issue も、GitHub から取る", () => {
  const shell = fakeShell([]);
  main([], shell);
  expect(shell.ran).toEqual([expect.stringContaining("/issues?state=all&")]);
});

// 抜けた項目があっても、JSON としては読めてしまい、違う答えになる
it("使う項目を、どれも GitHub の答えから取り出す", () => {
  const shell = fakeShell([]);
  main(["blur"], shell);
  const fields = (item: object) => `{${Object.keys(item).join(", ")}}`;
  expect(shell.ran).toEqual([
    expect.stringContaining(fields(issue(1, "a"))),
    expect.stringContaining(fields(comment(1, "a"))),
  ]);
});

it.each([
  ["issue", ISSUES],
  ["コメント", COMMENTS],
])("%sを読めなければ、見つからないとは言わず、理由を出して 1 で終わる", (_, start) => {
  const shell = fakeShell([]);
  main(["blur"], shell);
  const command = shell.ran.find((line) => line.startsWith(start)) ?? "";
  vi.mocked(console.log).mockClear();
  expect(main(["blur"], fakeShell([command]))).toBe(1);
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(`failed: ${command}`);
});

it("知らないフラグなら、何も読まずに、使い方を出して 2 で終わる", () => {
  const shell = fakeShell([]);
  expect(main(["--state", "open"], shell)).toBe(2);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("usage: node <skills>/working-rules/scripts/find-issues.ts"),
  );
});
