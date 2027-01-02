import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  breakCheck,
  checkList,
  failingAnyway,
  main,
  readList,
  type Break,
  type RunTests,
  type TestRun,
} from "./break-check.ts";
import type { Attempt, Shell } from "./shell.ts";
import { fakeShell } from "./test/fake-shell.ts";

const ORIGINAL = "export const limit = a < b;\n";
const FAILED = [" FAIL  |unit| a.test.ts > 上限を守る", "", " Tests  1 failed | 3 passed (4)"].join(
  "\n",
);

let dir: string;
let file: string;
// < を <= に変える、どのテストにも使える壊し方
let toLessOrEqual: Break;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "break-check-"));
  file = join(dir, "a.ts");
  writeFileSync(file, ORIGINAL);
  toLessOrEqual = { file, search: "<", replace: "<=" };
});
afterEach(() => rmSync(dir, { recursive: true }));

const PASSED: TestRun = { passed: true, output: " Tests  4 passed (4)" };

// テストを流す代わりに、流した時のファイルの中身を覚え、決めた結果を返す。unbroken は、壊さずに流したときの結果
function fakeTests(run: TestRun, unbroken = PASSED) {
  const seen: string[] = [];
  const runTests = (testFiles: string[]) => {
    const content = readFileSync(file, "utf8");
    seen.push(`${testFiles.join(" ")}: ${content}`);
    return content === ORIGINAL ? unbroken : run;
  };
  return { seen, runTests };
}

describe("breakCheck", () => {
  const check = (runTests: RunTests, toBreak = toLessOrEqual, testFiles = ["a.test.ts"]) =>
    breakCheck(runTests, failingAnyway(runTests, testFiles), toBreak, testFiles);

  it("壊したコードでテストを流し、落ちれば見つけたとして、落ちたテストを出す", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    expect(check(runTests, toLessOrEqual, ["a.test.ts", "b.test.ts"])).toEqual({
      caught: true,
      failed: [" FAIL  |unit| a.test.ts > 上限を守る"],
      ignored: [],
    });
    // 落ちたので、元に戻してから、壊さなくても落ちるかを見る
    expect(seen).toEqual([
      "a.test.ts b.test.ts: export const limit = a <= b;\n",
      `a.test.ts b.test.ts: ${ORIGINAL}`,
    ]);
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("壊してもテストが通れば、見つけられなかったとする", () => {
    const { seen, runTests } = fakeTests(PASSED);
    expect(check(runTests)).toEqual({ caught: false, ignored: [] });
    // 落ちたものがなければ、壊さずに流して比べることもない
    expect(seen).toHaveLength(1);
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("テストが落ちずに止まれば(読めないファイル)、見つけたとはせず、出力の終わりを添えて止める", () => {
    const output = "Error: Transform failed\n Test Files  1 failed (1)\n      Tests  no tests";
    const { seen, runTests } = fakeTests({ passed: false, output });
    expect(() => check(runTests)).toThrow(/Transform failed[\s\S]*didn't run/);
    // 比べるものがなければ、壊さずに流すこともない
    expect(seen).toHaveLength(1);
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("テストが終わらず、動かすプロセスごと止められれば、見つけたとして、どのファイルで止まったかを出す", () => {
    const cutOff =
      "Worker exited unexpectedly with signal SIGTERM during started state while running test file /work/a.test.ts";
    const { runTests } = fakeTests({
      passed: false,
      output: `Error: [vitest-pool]: Worker forks emitted error.\n\nCaused by: Error: ${cutOff}\n ❯ ChildProcess.emit`,
    });
    expect(check(runTests)).toEqual({
      caught: true,
      failed: [cutOff],
      ignored: [],
    });
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  // テストが受け止めなかったエラーがあったときの、Vitest の出力
  const withUnhandled = (files: string, tests: string, rejection = "Error: lost") =>
    [
      "⎯⎯⎯⎯ Unhandled Errors ⎯⎯⎯⎯",
      "",
      "⎯⎯⎯⎯ Unhandled Rejection ⎯⎯⎯⎯⎯",
      rejection,
      " ❯ a.ts:2:43",
      "",
      "⎯⎯⎯⎯⎯ Uncaught Exception ⎯⎯⎯⎯⎯",
      "TypeError: late",
      " ❯ Timeout._onTimeout a.ts:3:48",
      "",
      "⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯ Error ⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯",
      "TypeError: on the page",
      "⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯",
      "",
      ` Test Files  ${files}`,
      `      Tests  ${tests}`,
      "     Errors  3 errors",
    ].join("\n");

  it("テストが全て通っても、受け止められなかったエラーがあれば、見つけたとして、そのエラーを出す", () => {
    const output = withUnhandled("1 passed (1)", "4 passed (4)");
    const { runTests } = fakeTests({ passed: false, output });
    expect(check(runTests)).toEqual({
      caught: true,
      failed: [
        "Unhandled Rejection: Error: lost",
        "Uncaught Exception: TypeError: late",
        "Error: TypeError: on the page",
      ],
      ignored: [],
    });
  });

  const UNREAD = " FAIL  |unit| a.test.ts [ a.test.ts ]";
  it.each([
    [
      "読めないファイルもあれば",
      `⎯⎯⎯ Failed Suites 1 ⎯⎯⎯\n\n${UNREAD}\nError: x\n${withUnhandled("1 failed | 1 passed (2)", "4 passed (4)")}`,
    ],
    ["どのテストも流れていなければ", withUnhandled("1 skipped (1)", "4 skipped (4)")],
  ])("受け止められなかったエラーがあっても、%s、見つけたとはしない", (_, output) => {
    const { runTests } = fakeTests({ passed: false, output });
    expect(() => check(runTests)).toThrow("didn't run");
  });

  it("受け止められなかったエラーがあっても、落ちたテストがあれば、そのテストだけを出す", () => {
    const failed = " FAIL  |unit| a.test.ts > 上限を守る";
    const output = `${failed}\n${withUnhandled("1 failed (1)", "1 failed | 3 passed (4)")}`;
    const { runTests } = fakeTests({ passed: false, output });
    expect(check(runTests)).toEqual({
      caught: true,
      failed: [failed],
      ignored: [],
    });
  });

  it.each([
    "Error: Transform failed with 1 error:",
    "TypeError: Failed to fetch dynamically imported module: http://localhost:63315/src/a.ts",
  ])(
    "テストが全て通っても、後から読み込むファイルが読めなければ、見つけたとはしない(%s)",
    (error) => {
      const output = withUnhandled("1 passed (1)", "4 passed (4)", error);
      const { runTests } = fakeTests({ passed: false, output });
      expect(() => check(runTests)).toThrow("didn't run");
    },
  );

  describe("壊さなくても落ちるものがあるとき", () => {
    const KNOWN = " FAIL  |unit| b.test.ts > 前から落ちる";
    const NEW = " FAIL  |unit| a.test.ts > 上限を守る";
    // 落ちた結果。suites は始められなかったもの、errors はその後に出るエラー、passed は通ったテストの数
    const failed = (
      tests: string[],
      {
        suites = [],
        errors = [],
        passed = 3,
      }: Partial<Record<"suites" | "errors", string[]>> & { passed?: number } = {},
    ): TestRun => {
      const counts = [
        ...(tests.length > 0 ? [`${tests.length} failed`] : []),
        ...(passed > 0 ? [`${passed} passed`] : []),
      ];
      return {
        passed: false,
        output: [
          ...(suites.length > 0 ? ["⎯⎯⎯ Failed Suites 1 ⎯⎯⎯", ...suites, "Error: x", ""] : []),
          ...(tests.length > 0 ? ["⎯⎯⎯ Failed Tests 1 ⎯⎯⎯", ...tests, "Error: x", ""] : []),
          ...(errors.length > 0 ? ["⎯⎯⎯ Unhandled Errors ⎯⎯⎯", "", ...errors] : []),
          `      Tests  ${counts.length > 0 ? counts.join(" | ") : "no tests"}`,
        ].join("\n"),
      };
    };
    const rejectionOf = (error: string) => ["⎯⎯⎯⎯ Unhandled Rejection ⎯⎯⎯⎯⎯", error, ""];
    const rejection = rejectionOf("Error: lost");
    const CUT_OFF = "Worker exited unexpectedly while running test file /work/c.test.ts";
    // Vitest 自身のエラー
    const cutOff = [
      "⎯⎯⎯⎯ Unhandled Error ⎯⎯⎯⎯⎯",
      "Error: [vitest-pool]: Worker forks emitted error.",
      `Caused by: Error: ${CUT_OFF}`,
    ];
    const aborted = [
      "⎯⎯⎯⎯ Unhandled Error ⎯⎯⎯⎯⎯",
      "Error: Failed to run the test /work/c.test.ts.",
    ];

    it("壊したために落ちたテストだけで、見つけたとする", () => {
      const { runTests } = fakeTests(failed([KNOWN, NEW]), failed([KNOWN]));
      expect(check(runTests)).toEqual({ caught: true, failed: [NEW], ignored: [KNOWN] });
    });

    it("読めないファイルがあっても、ほかに壊したために落ちたテストがあれば、見つけたとする", () => {
      const { runTests } = fakeTests(failed([KNOWN, NEW], { suites: [UNREAD] }), failed([KNOWN]));
      expect(check(runTests)).toEqual({ caught: true, failed: [UNREAD, NEW], ignored: [KNOWN] });
    });

    it.each([
      ["テスト", failed([KNOWN])],
      ["始められなかったファイル", failed([], { suites: [UNREAD] })],
      ["受け止められなかったエラー", failed([], { errors: rejection })],
      [
        "受け止められなかった、読み込めないエラー",
        failed([], { errors: rejectionOf("Error: Transform failed") }),
      ],
      ["、外から止めたファイル", failed([], { errors: cutOff })],
    ])("落ちたのが、壊さなくても落ちる%sだけなら、見つけられなかったとする", (_, run) => {
      const { runTests } = fakeTests(run, run);
      expect(check(runTests)).toMatchObject({
        caught: false,
        ignored: [expect.any(String)],
      });
    });

    it("壊したためのエラーを、どのテストも受け止めなければ、見つけたとして、そのエラーを出す", () => {
      const run = failed([KNOWN], { errors: rejection, passed: 0 });
      const { runTests } = fakeTests(run, failed([KNOWN], { passed: 0 }));
      expect(check(runTests)).toEqual({
        caught: true,
        failed: ["Unhandled Rejection: Error: lost"],
        ignored: [KNOWN],
      });
    });

    it("同じ名前のテストが、壊さないときより多く落ちれば、見つけたとする", () => {
      const { runTests } = fakeTests(failed([KNOWN, KNOWN]), failed([KNOWN]));
      expect(check(runTests)).toEqual({ caught: true, failed: [KNOWN], ignored: [KNOWN] });
    });

    it("同じ言葉のエラーでも、壊さなくても出すのが別のファイルなら、見つけたとする", () => {
      const errorIn = (path: string) => [
        ...rejection,
        `This error originated in "${path}" test file. It doesn't mean the error was thrown inside it.`,
        "⎯⎯⎯⎯",
      ];
      const known = errorIn("b.test.ts");
      const { runTests } = fakeTests(
        failed([], { errors: [...known, ...errorIn("a.test.ts")] }),
        failed([], { errors: known }),
      );
      expect(check(runTests)).toEqual({
        caught: true,
        failed: ["Unhandled Rejection: Error: lost (a.test.ts)"],
        ignored: ["Unhandled Rejection: Error: lost (b.test.ts)"],
      });
    });

    it.each([
      ["読めないファイルがあれば", { suites: [UNREAD] }, "keep it valid JavaScript"],
      ["Vitest が流せないファイルがあれば", { errors: aborted }, "couldn't run one of the files"],
    ])("壊したために%s、見つけられなかったともせず、そう断って止める", (_, more, reason) => {
      const { runTests } = fakeTests(failed([KNOWN], more), failed([KNOWN]));
      expect(() => check(runTests)).toThrow(reason);
    });

    it("テストは通ったのに、何が落ちたか分からなければ、止める", () => {
      const { runTests } = fakeTests(failed([]));
      expect(() => check(runTests)).toThrow("didn't run with the break");
    });

    it("壊しても壊さなくても、流れたテストが1つもなければ、そう断って止める", () => {
      const run = failed([], { suites: [UNREAD], passed: 0 });
      const { runTests } = fakeTests(run, run);
      expect(() => check(runTests)).toThrow("don't run without the break either");
    });

    it.each([
      ["何も流れなければ", { passed: false, output: "Error: no config" }],
      ["Vitest が流せないファイルがあれば", failed([KNOWN], { errors: aborted })],
    ])("壊さずに流したとき、%s、見つけたとはせず、止める", (_, unbroken) => {
      const { runTests } = fakeTests(failed([NEW]), unbroken);
      expect(() => check(runTests)).toThrow("didn't run without the break");
    });
  });

  it("止まったときの出力が長ければ、終わりだけを添える", () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`);
    const { runTests } = fakeTests({ passed: false, output: lines.join("\n") });
    expect(() => check(runTests)).toThrow("line 100");
    expect(() => check(runTests)).not.toThrow(/line 1\n/);
  });

  it("テストを流す途中で失敗しても、ファイルを元に戻す", () => {
    const runTests = () => {
      throw new Error("interrupted");
    };
    expect(() => check(runTests)).toThrow("interrupted");
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it.each([
    ["ない", "<="],
    ["何か所もある", "t"],
  ])("探す文字が%sときは、壊さずに止める", (_, search) => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    expect(() => check(runTests, { file, search, replace: "x" })).toThrow("not once");
    expect(seen).toEqual([]);
  });

  it("壊すファイルがなければ、テストを流さずに止める", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    const missing = { ...toLessOrEqual, file: join(dir, "missing.ts") };
    expect(() => check(runTests, missing)).toThrow("ENOENT");
    expect(seen).toEqual([]);
    expect(existsSync(missing.file)).toBe(false);
  });

  it("置き換える文字は、そのまま入れる($ を置き換えの記号として読まない)", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    check(runTests, { file, search: "<", replace: "$&$&" });
    expect(seen[0]).toBe("a.test.ts: export const limit = a $&$& b;\n");
  });
});

// checkList を流し、出した行と、どれもテストが見つけたかを返す
function runList(...args: Parameters<typeof checkList>) {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const allCaught = checkList(...args);
  return { lines: log.mock.calls.flatMap(([text]) => text.split("\n")), allCaught };
}

describe("checkList", () => {
  // 流したときのファイルの中身で、テストが落ちるかを決める
  const byContent = (failing: Record<string, string>) => (): TestRun => {
    const output = failing[readFileSync(file, "utf8")];
    return output === undefined
      ? { passed: true, output: " Tests  4 passed (4)" }
      : { passed: false, output };
  };

  it("壊し方を順に試し、1つごとに結果を出して、最後に数を出す", () => {
    const runTests = byContent({
      "export const limit = a <= b;\n": FAILED,
      "export const limit = a < c;\n": "Error: Transform failed\n      Tests  no tests",
    });
    const { lines, allCaught } = runList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { file, search: "a <", replace: "a >", tests: ["a.test.ts"] },
      { file, search: "b;", replace: "c;", tests: ["a.test.ts"] },
      { file, search: "<=", replace: "x", tests: ["a.test.ts"] },
    ]);
    expect(lines).toEqual([
      `caught: ${file}: "<" -> "<="`,
      " FAIL  |unit| a.test.ts > 上限を守る",
      `NOT CAUGHT: ${file}: "a <" -> "a >"`,
      `not run: ${file}: "b;" -> "c;"`,
      "    Error: Transform failed",
      "          Tests  no tests",
      "    the tests didn't run with the break; keep it valid JavaScript, unless a hook failed",
      `not run: ${file}: "<=" -> "x"`,
      `    '<=' occurs 0 times in ${file}, not once`,
      "4 breaks: 1 caught, 1 not caught, 2 not run",
    ]);
    expect(allCaught).toBe(false);
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("1つの結果は、次の壊し方のテストを流す前に出す(止められても、そこまでの結果が残る)", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    // 壊したファイルで流すたびに、それまでに出した結果の行
    const printed: string[][] = [];
    const runTests = ([test]: string[]): TestRun => {
      if (readFileSync(file, "utf8") === ORIGINAL) return PASSED;
      printed.push(log.mock.calls.map(([text]) => text.split(":")[0]));
      if (test === "a.test.ts") return { passed: false, output: FAILED };
      return test === "b.test.ts" ? PASSED : { passed: false, output: "Error: no config" };
    };
    checkList(
      runTests,
      ["a", "b", "c", "a"].map((name) => ({ ...toLessOrEqual, tests: [`${name}.test.ts`] })),
    );
    expect(printed).toEqual([
      [],
      ["caught"],
      ["caught", "NOT CAUGHT"],
      ["caught", "NOT CAUGHT", "not run"],
    ]);
  });

  it("どれもテストが見つければ、全て見つけたとする", () => {
    const runTests = byContent({
      "export const limit = a <= b;\n": FAILED,
      "export const limit = a > b;\n": FAILED,
    });
    const { lines, allCaught } = runList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { file, search: "<", replace: ">", tests: ["a.test.ts"] },
    ]);
    expect(lines.at(-1)).toBe("2 breaks: 2 caught, 0 not caught, 0 not run");
    expect(allCaught).toBe(true);
  });

  it.each([
    ["見つからない", { passed: true, output: " Tests  4 passed (4)" }],
    ["試せない", { passed: false, output: "Error: Transform failed" }],
  ])("1つでも%sものがあれば、全て見つけたとはしない", (_, last) => {
    const runTests = ([test]: string[]) => {
      if (readFileSync(file, "utf8") === ORIGINAL) return PASSED;
      return test === "a.test.ts" ? { passed: false, output: FAILED } : last;
    };
    const { allCaught } = runList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["b.test.ts"] },
    ]);
    expect(allCaught).toBe(false);
  });

  it("壊し方ごとに、そのテストを流し、壊さずに流すのは、全部のテストをまとめて1度だけ", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    runList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts", "b.test.ts"] },
      { file, search: "b", replace: "c", tests: ["b.test.ts", "c.test.ts"] },
    ]);
    expect(seen).toEqual([
      "a.test.ts b.test.ts: export const limit = a <= b;\n",
      `a.test.ts b.test.ts c.test.ts: ${ORIGINAL}`,
      "b.test.ts c.test.ts: export const limit = a < c;\n",
    ]);
  });

  it("壊さなくても落ちるものは、数えずに、終わりに1度だけ出す", () => {
    const known = " FAIL  |unit| a.test.ts > 前から落ちる";
    const runTests = byContent({
      [ORIGINAL]: known,
      "export const limit = a <= b;\n": `${known}\n${FAILED}`,
      "export const limit = a > b;\n": `${known}\n Tests  1 failed | 3 passed (4)`,
    });
    const { lines, allCaught } = runList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { file, search: "<", replace: ">", tests: ["a.test.ts"] },
    ]);
    expect(lines).toEqual([
      `caught: ${file}: "<" -> "<="`,
      " FAIL  |unit| a.test.ts > 上限を守る",
      `NOT CAUGHT: ${file}: "<" -> ">"`,
      "not counted, since these fail without a break too:",
      known,
      "2 breaks: 1 caught, 1 not caught, 0 not run",
    ]);
    expect(allCaught).toBe(false);
  });
});

describe("checkList で、壊さなくても流せないファイルが混じるとき", () => {
  const ABORTED = "⎯⎯⎯ Unhandled Error ⎯⎯⎯\nError: no browser\n Tests  4 passed (4)";

  it("ほかの壊し方は、そのテストだけを壊さずに流して比べ、どちらも1度ずつしか流さない", () => {
    const seen: string[] = [];
    const runTests = (testFiles: string[]): TestRun => {
      const broken = readFileSync(file, "utf8") !== ORIGINAL;
      seen.push(`${broken ? "broken" : "as is"}: ${testFiles.join(" ")}`);
      if (testFiles.includes("b.browser.test.ts")) return { passed: false, output: ABORTED };
      return broken ? { passed: false, output: FAILED } : PASSED;
    };
    const { lines } = runList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["b.browser.test.ts"] },
      { ...toLessOrEqual, tests: ["a.test.ts"] },
    ]);
    expect(lines.at(-1)).toBe("3 breaks: 2 caught, 0 not caught, 1 not run");
    expect(seen).toEqual([
      "broken: a.test.ts",
      "as is: a.test.ts b.browser.test.ts",
      "as is: a.test.ts",
      "broken: b.browser.test.ts",
      "broken: a.test.ts",
    ]);
  });
});

describe("readList", () => {
  it("壊し方の一覧を読む", () => {
    const list = [
      { file: "a.ts", search: "<", replace: "<=", tests: ["a.test.ts", "b.test.ts"] },
      { file: "b.ts", search: "x", replace: "", tests: ["b.test.ts"] },
    ];
    expect(readList(JSON.stringify(list))).toEqual(list);
  });

  it.each([
    ["空", []],
    ["配列でない", "a.ts"],
  ])("一覧が%sなら止める", (_, list) => {
    expect(() => readList(JSON.stringify(list))).toThrow("non-empty array");
  });

  const entry = { file: "a.ts", search: "<", replace: "<=", tests: ["a.test.ts"] };
  it.each([
    ["file がない", { ...entry, file: undefined }],
    ["search が文字でない", { ...entry, search: 1 }],
    ["replace がない", { ...entry, replace: undefined }],
    ["tests がない", { ...entry, tests: undefined }],
    ["tests が空", { ...entry, tests: [] }],
    ["tests に文字でないものがある", { ...entry, tests: ["a.test.ts", 1] }],
    ["null である", null],
  ])("%s壊し方があれば、何番目かを添えて止める", (_, wrong) => {
    expect(() => readList(JSON.stringify([entry, wrong]))).toThrow(/^entry 2 needs/);
  });

  it("JSON として読めなければ止める", () => {
    expect(() => readList("[{")).toThrow(SyntaxError);
  });
});

describe("main", () => {
  const CAUGHT = { succeeded: false, output: FAILED, stopped: false };
  const MISSED = { succeeded: true, output: " Tests  4 passed (4)", stopped: false };

  // Vitest が見つける、テストのファイル
  const LISTED = JSON.stringify(
    ["a.test.ts", "b.test.ts", "c.test.ts", "sub/d.test.ts"].map((path) => ({
      file: resolve(path),
      projectName: "unit",
    })),
  );

  // テストを流す代わりに、流したコマンドとその時のファイルの中身を覚え、決めた結果を返す。unbroken は、壊さずに流したときの結果
  function vitestShell(
    result: Attempt,
    unbroken = MISSED,
  ): Shell & { seen: string[]; ran: string[] } {
    const seen: string[] = [];
    const attempt = (command: string, args: string[]) => {
      const content = readFileSync(file, "utf8");
      seen.push(`${[command, ...args].join(" ")}: ${content}`);
      return content === ORIGINAL ? unbroken : result;
    };
    return { ...fakeShell([], { "npx vitest list --filesOnly": LISTED }), attempt, seen };
  }

  // 一覧のファイルを書き、その道のりを返す
  function writeList(list: unknown): string {
    const listFile = join(dir, "breaks.json");
    writeFileSync(listFile, JSON.stringify(list));
    return listFile;
  }

  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("壊し方を1つ渡せば、そのファイルを壊して、渡したテストを流し、見つけたテストを出す", () => {
    const shell = vitestShell(CAUGHT);
    expect(main([file, "<", "<=", "a.test.ts", "b.test.ts"], shell)).toBe(0);
    expect(shell.seen).toEqual([
      "npx vitest run a.test.ts b.test.ts: export const limit = a <= b;\n",
      `npx vitest run a.test.ts b.test.ts: ${ORIGINAL}`,
    ]);
    expect(console.log).toHaveBeenCalledWith(
      "caught: the test run fails with the break\n FAIL  |unit| a.test.ts > 上限を守る",
    );
  });

  it("テストの出力に色が付いていても、見つけたテストを、色を外して出す", () => {
    const output = [
      "\u001b[41m\u001b[1m FAIL \u001b[22m\u001b[49m \u001b[30m\u001b[42m unit \u001b[49m\u001b[39m a.test.ts\u001b[2m > \u001b[22m上限を守る",
      "",
      "\u001b[2m      Tests \u001b[22m \u001b[1m\u001b[31m1 failed\u001b[39m\u001b[22m\u001b[2m | \u001b[22m\u001b[1m\u001b[32m3 passed\u001b[39m\u001b[22m\u001b[90m (4)\u001b[39m",
    ].join("\n");
    expect(main([file, "<", "<=", "a.test.ts"], vitestShell({ ...CAUGHT, output }))).toBe(0);
    expect(console.log).toHaveBeenCalledWith(
      "caught: the test run fails with the break\n FAIL   unit  a.test.ts > 上限を守る",
    );
  });

  it("壊し方を1つ渡し、テストが見つけなければ、1 で終わる", () => {
    expect(main([file, "<", "<=", "a.test.ts"], vitestShell(MISSED))).toBe(1);
  });

  it("壊し方を1つ渡し、壊さなくても落ちるテストだけが落ちれば、数えなかったと出して、1 で終わる", () => {
    expect(main([file, "<", "<=", "a.test.ts"], vitestShell(CAUGHT, CAUGHT))).toBe(1);
    expect(console.log).toHaveBeenCalledWith(
      [
        "NOT CAUGHT: nothing fails because of the break",
        "not counted, since these fail without a break too:",
        " FAIL  |unit| a.test.ts > 上限を守る",
      ].join("\n"),
    );
  });

  it("壊し方を1つ渡し、試せなければ、理由を出して 2 で終わる", () => {
    const shell = vitestShell(CAUGHT);
    expect(main([file, "<=", "<", "a.test.ts"], shell)).toBe(2);
    expect(shell.seen).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(`'<=' occurs 0 times in ${file}, not once`);
  });

  it("書き間違い・名前の一部・行を付けたものを渡せば、何も壊さずに、それだけを挙げて 2 で終わる", () => {
    const shell = vitestShell(MISSED);
    const wrong = ["aa.test.ts", "d.test.ts", "sub/d", "a.test/", "a.test.ts:3"];
    expect(main([file, "<", "<=", "a.test.ts", ...wrong], shell)).toBe(2);
    // --json は最後: 後ろに言葉があると、Vitest はそのファイルに書き出す
    expect(shell.ran).toEqual([
      "npx vitest list --filesOnly a.test.ts aa.test.ts d.test.ts sub/d a.test/ a.test.ts:3 --json",
    ]);
    expect(shell.seen).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      "Not a test file that Vitest runs, nor a folder with one: aa.test.ts, d.test.ts, sub/d, a.test/, a.test.ts:3",
    );
  });

  it.each(["sub", "./sub/"])(
    "テストのあるフォルダ(%s)を渡せば、そのまま Vitest に渡す",
    (folder) => {
      const shell = vitestShell(CAUGHT);
      expect(main([file, "<", "<=", folder], shell)).toBe(0);
      expect(shell.seen[0]).toBe(`npx vitest run ${folder}: export const limit = a <= b;\n`);
    },
  );

  it("空の名前が混じれば、Vitest に何も聞かずに、2 で終わる", () => {
    const shell = vitestShell(MISSED);
    expect(main([file, "<", "<=", "a.test.ts", ""], shell)).toBe(2);
    expect([...shell.ran, ...shell.seen]).toEqual([]);
    expect(console.error).toHaveBeenCalledWith("The name of a test file is empty");
  });

  it("--list のどれかにテストの見つからないものがあれば、初めの壊し方も試さずに、1度だけ挙げて、2 で終わる", () => {
    const listFile = writeList([
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["aa.test.ts"] },
      { ...toLessOrEqual, tests: ["aa.test.ts", "a.test.ts"] },
    ]);
    const shell = vitestShell(CAUGHT);
    expect(main(["--list", listFile], shell)).toBe(2);
    // 長い一覧でも、コマンドが OS の上限を超えないように
    expect(shell.ran).toEqual(["npx vitest list --filesOnly a.test.ts aa.test.ts --json"]);
    expect(shell.seen).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      "Not a test file that Vitest runs, nor a folder with one: aa.test.ts",
    );
  });

  it("--list で一覧のファイルを渡せば、壊し方ごとに、そのテストを流し、結果を出す", () => {
    const listFile = writeList([
      { file, search: "<", replace: "<=", tests: ["a.test.ts"] },
      { file, search: "b;", replace: "c;", tests: ["b.test.ts", "c.test.ts"] },
    ]);
    const shell = vitestShell(CAUGHT);
    expect(main(["--list", listFile], shell)).toBe(0);
    expect(shell.seen).toEqual([
      "npx vitest run a.test.ts: export const limit = a <= b;\n",
      `npx vitest run a.test.ts b.test.ts c.test.ts: ${ORIGINAL}`,
      "npx vitest run b.test.ts c.test.ts: export const limit = a < c;\n",
    ]);
    expect(console.log).toHaveBeenLastCalledWith("2 breaks: 2 caught, 0 not caught, 0 not run");
  });

  it("--list の壊し方を、テストが見つけなければ、1 で終わる", () => {
    const listFile = writeList([{ ...toLessOrEqual, tests: ["a.test.ts"] }]);
    expect(main(["--list", listFile], vitestShell(MISSED))).toBe(1);
    expect(console.log).toHaveBeenLastCalledWith("1 break: 0 caught, 1 not caught, 0 not run");
  });

  it("--list の途中で止められれば(Ctrl-C)、残りは試さずに、1 で終わる", () => {
    const listFile = writeList([
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["b.test.ts"] },
    ]);
    const shell = vitestShell({ ...CAUGHT, stopped: true });
    expect(main(["--list", listFile], shell)).toBe(1);
    expect(shell.seen).toHaveLength(1);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("stopped during this break"));
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("stopped before this break"));
  });

  it("壊さずに流す間に止められても(Ctrl-C)、見つけたとはせず、残りは試さない", () => {
    const listFile = writeList([
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["b.test.ts"] },
    ]);
    const shell = vitestShell(CAUGHT, { ...MISSED, stopped: true });
    expect(main(["--list", listFile], shell)).toBe(1);
    expect(shell.seen).toHaveLength(2);
    expect(console.log).toHaveBeenLastCalledWith("2 breaks: 0 caught, 0 not caught, 2 not run");
  });

  it("--list の一覧が読めなければ、テストを流さずに、2 で終わる", () => {
    const shell = vitestShell(CAUGHT);
    expect(main(["--list", writeList([])], shell)).toBe(2);
    expect(shell.seen).toEqual([]);
  });

  it.each([
    [["a.ts", "<", "<="]],
    [["--list"]],
    [["--list", "breaks.json", "a.test.ts"]],
    [["a.ts", "-1", "1", "a.test.ts"]],
  ])("引数が %j なら、テストを流さずに、使い方を出して 2 で終わる", (args) => {
    const shell = vitestShell(CAUGHT);
    expect(main(args, shell)).toBe(2);
    expect(shell.seen).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("usage: node scripts/break-check.ts"),
    );
  });
});

describe("使い方", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const run = (...args: string[]) =>
    spawnSync("node", ["scripts/break-check.ts", ...args], { cwd: root, encoding: "utf8" });

  it("--help は、2つの使い方と、一覧の JSON の形を出す", () => {
    const { status, stdout } = run("--help");
    expect(status).toBe(0);
    expect(stdout).toContain("break-check.ts <file> <search> <replace> <test-file>…");
    expect(stdout).toContain("break-check.ts --list <breaks.json>");
    const shape = stdout.split("\n").find((line) => line.includes("<breaks.json>:"));
    const fields = [...(shape ?? "").matchAll(/"(\w+)":/g)].map(([, name]) => name);
    expect(fields).toEqual(["file", "search", "replace", "tests"]);
  });

  it("引数が違えば、--help と同じ使い方を出して止める", () => {
    const help = run("--help").stdout;
    const { status, stderr } = run("--list", "breaks.json", "a.test.ts");
    expect(stderr).toBe(help);
    expect(status).toBe(2);
  });
});
