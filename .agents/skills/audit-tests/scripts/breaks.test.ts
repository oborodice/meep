import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./breaks.ts";

const TESTS = "src/a.test.ts\nsrc/B.browser.test.ts";

const run = (choice: string, source: string, ...args: string[]) =>
  main([choice, ...args], fakeShell([], { "git ls-files": TESTS }), (path) =>
    path.endsWith(".json") ? "" : source,
  );

const printed = () => vi.mocked(console.log).mock.calls.flat().map(String);

// 壊し方の一覧の行から、番号を除いたもの
function breaksOf(source: string, file = "src/a.ts"): string[] {
  expect(run(file, source)).toBe(0);
  const [name, ...lines] = printed();
  expect(name).toBe(file);
  return lines.map((line) => line.replace(/^\d+\. /, ""));
}

// 選んだ壊し方で壊した後の、ファイルの中身
function broken(source: string, numbers: string): string[] {
  expect(run(`src/a.ts:${numbers}`, source)).toBe(0);
  const list = JSON.parse(printed().join("")) as { search: string; replace: string }[];
  return list.map(({ search, replace }) => {
    expect(source.split(search)).toHaveLength(2);
    return source.replace(search, () => replace);
  });
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("壊し方の一覧", () => {
  it.each([
    ["条件を、いつも偽・いつも真に", "if (a) return;", ["1: a -> false", "1: a -> true"]],
    ["? : の条件も", "const b = a ? 1 : 2;", ["1: a -> false", "1: a -> true"]],
    ["2つの条件の片方だけに", "const c = a && b;", ["1: a && b -> (a)", "1: a && b -> (b)"]],
    ["限りを1つずらす", "const c = a > 10;", ["1: a > 10 -> a >= 10"]],
    [
      "以上・以下・未満も",
      "const c = [a >= 1, a <= 2, a < 3];",
      ["1: a >= 1 -> a > 1", "1: a <= 2 -> a < 2", "1: a < 3 -> a <= 3"],
    ],
    ["文をなくす", "\nsave(a);\ncount++;", ["2: save(a); -> ;", "3: count++; -> ;"]],
    [
      "待つ文は、なくすか、待たない",
      "await save(a);",
      ["1: await save(a); -> ;", "1: await save(a); -> void save(a);"],
    ],
  ])("%s", (_, source, expected) => {
    expect(breaksOf(`async function f() {${source}}`)).toEqual(expected);
  });

  it("足し算・等しいかの比べ・値を返す文は、壊さない", () => {
    expect(breaksOf("function f(a: number) { return a + 1 === 2; }")).toEqual([]);
  });

  it("何行にもなる所は1行にまとめ、90文字を超える所は切る", () => {
    expect(breaksOf(`${"a".repeat(89)};`)).toEqual([`1: ${"a".repeat(89)}; -> ;`]);
    vi.mocked(console.log).mockClear();
    expect(breaksOf(`${"a".repeat(90)};`)).toEqual([`1: ${"a".repeat(90)}… -> ;`]);
    expect(breaksOf("a(\n  1,\n);")).toContain("1: a( 1, ); -> ;");
  });

  it("Svelte のファイルは、スクリプトも、マークアップの条件と属性も。見た目だけの属性は除く", () => {
    const source = [
      '<script lang="ts">',
      "  let { shown }: { shown: boolean } = $props();",
      "  start();",
      "</script>",
      "",
      "{#if shown}",
      '  <p class="text-sm" style="color: red" role="alert">{shown}</p>',
      "{/if}",
    ].join("\n");
    expect(breaksOf(source, "src/B.svelte")).toEqual([
      "3: start(); -> ;",
      "6: shown -> false",
      "6: shown -> true",
      '7: role="alert" -> (removed)',
    ]);
  });
});

it("ファイルがいくつもあれば、名前の下に、それぞれの一覧を出す", () => {
  expect(run("src/a.ts", "save();", "src/b.ts")).toBe(0);
  expect(printed()).toEqual(["src/a.ts", "1. 1: save(); -> ;", "src/b.ts", "1. 1: save(); -> ;"]);
});

describe("選んだものを、break-check が読む形で出す", () => {
  it("ファイルと、自分のテストが付く", () => {
    expect(run("src/a.ts:1", "save();")).toBe(0);
    expect(JSON.parse(printed().join(""))).toEqual([
      { file: "src/a.ts", search: "save();", replace: ";", tests: ["src/a.test.ts"] },
    ]);
  });

  it("--tests で、流すテストを選べる", () => {
    expect(run("src/a.ts:1", "save();", "--tests", "src/,shared/")).toBe(0);
    expect(JSON.parse(printed().join(""))).toMatchObject([{ tests: ["src/", "shared/"] }]);
  });

  it("ファイルがいくつもあれば、それぞれのテストを付けて、1つの一覧にする", () => {
    expect(run("src/a.ts:2", "save();\nsend();", "src/B.svelte.ts:1")).toBe(0);
    expect(JSON.parse(printed().join(""))).toEqual([
      { file: "src/a.ts", search: "send();", replace: ";", tests: ["src/a.test.ts"] },
      {
        file: "src/B.svelte.ts",
        search: "save();",
        replace: ";",
        tests: ["src/B.browser.test.ts"],
      },
    ]);
  });

  it("番号は、並べても、範囲でもよい", () => {
    expect(broken("a();\nb();\nc();\nd();", "1,3-4")).toEqual([
      ";\nb();\nc();\nd();",
      "a();\nb();\n;\nd();",
      "a();\nb();\nc();\n;",
    ]);
  });

  // break-check は、探す文字が1か所だけにないと止まる
  it.each([
    ["1", ";\nsave();\nsave();"],
    ["2", "save();\n;\nsave();"],
    ["3", "save();\nsave();\n;"],
  ])("同じ行がほかにもあれば、1か所に決まるまで前後の行を足す: %s番目", (number, expected) => {
    expect(broken("save();\nsave();\nsave();", number)).toEqual([expected]);
  });

  it.each(["0", "2", "1-2", "2-1", "x", ""])(
    "ない番号 %j は、理由を出して 1 で終わる",
    (numbers) => {
      expect(run(`src/a.ts:${numbers}`, "save();")).toBe(1);
      expect(console.error).toHaveBeenCalledWith(`src/a.ts: "${numbers}" is not in 1-1`);
    },
  );

  it("何行にもなる所も、その全部を置き換える", () => {
    expect(broken("a(\n  1,\n);\nb();", "1")).toEqual([";\nb();"]);
  });

  it("流すテストが見つからなければ、選ぶように言って 1 で終わる", () => {
    expect(run("src/c.ts:1", "save();")).toBe(1);
    expect(console.error).toHaveBeenCalledWith("no test imports src/c.ts: name some with --tests");
  });
});

it("読めないコードは、理由を出して 1 で終わる", () => {
  expect(run("src/a.ts", "if (")).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^src\/a\.ts: /));
});

it.each([
  ["ファイルがない", []],
  ["番号のあるファイルとないファイルが混ざる", ["a.ts:1", "b.ts"]],
  ["番号がないのに --tests がある", ["a.ts", "--tests", "src/"]],
])("%s なら、使い方を出す", (_, args) => {
  expect(main(args, fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
