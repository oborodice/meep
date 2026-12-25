import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { breakCheck, checkList, main, readList, type Break, type TestRun } from "./break-check.ts";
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

// テストを流す代わりに、流した時のファイルの中身を覚え、決めた結果を返す
function fakeTests(run: TestRun) {
  const seen: string[] = [];
  const runTests = (testFiles: string[]) => {
    seen.push(`${testFiles.join(" ")}: ${readFileSync(file, "utf8")}`);
    return run;
  };
  return { seen, runTests };
}

describe("breakCheck", () => {
  it("壊したコードでテストを流し、落ちれば見つけたとして、落ちたテストを出す", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts", "b.test.ts"])).toEqual({
      caught: true,
      failed: [" FAIL  |unit| a.test.ts > 上限を守る"],
    });
    expect(seen).toEqual(["a.test.ts b.test.ts: export const limit = a <= b;\n"]);
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("壊してもテストが通れば、見つけられなかったとする", () => {
    const { runTests } = fakeTests({ passed: true, output: " Tests  4 passed (4)" });
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toEqual({
      caught: false,
    });
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("テストが落ちずに止まれば(読めないファイル)、見つけたとはせず、出力の終わりを添えて止める", () => {
    const output = "Error: Transform failed\n Test Files  1 failed (1)\n      Tests  no tests";
    const { runTests } = fakeTests({ passed: false, output });
    expect(() => breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toThrow(
      /Transform failed[\s\S]*didn't run/,
    );
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("テストが終わらず、動かすプロセスごと止められれば、見つけたとして、どのファイルで止まったかを出す", () => {
    const cutOff =
      "Worker exited unexpectedly with signal SIGTERM during started state while running test file /work/a.test.ts";
    const { runTests } = fakeTests({
      passed: false,
      output: `Error: [vitest-pool]: Worker forks emitted error.\n\nCaused by: Error: ${cutOff}\n ❯ ChildProcess.emit`,
    });
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toEqual({
      caught: true,
      failed: [cutOff],
    });
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  // テストが受け止めなかったエラーがあったときの、Vitest の出力
  const withUnhandled = (files: string, tests: string, rejection = "Error: lost") =>
    [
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
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toEqual({
      caught: true,
      failed: [
        "Unhandled Rejection: Error: lost",
        "Uncaught Exception: TypeError: late",
        "Error: TypeError: on the page",
      ],
    });
  });

  it.each([
    ["読めないファイルもあれば", "1 failed | 1 passed (2)", "4 passed (4)"],
    ["どのテストも流れていなければ", "1 skipped (1)", "4 skipped (4)"],
  ])("受け止められなかったエラーがあっても、%s、見つけたとはしない", (_, files, tests) => {
    const { runTests } = fakeTests({ passed: false, output: withUnhandled(files, tests) });
    expect(() => breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toThrow("didn't run");
  });

  it("受け止められなかったエラーがあっても、落ちたテストがあれば、そのテストだけを出す", () => {
    const failed = " FAIL  |unit| a.test.ts > 上限を守る";
    const output = `${failed}\n${withUnhandled("1 failed (1)", "1 failed | 3 passed (4)")}`;
    const { runTests } = fakeTests({ passed: false, output });
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toEqual({
      caught: true,
      failed: [failed],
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
      expect(() => breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toThrow("didn't run");
    },
  );

  it("止まったときの出力が長ければ、終わりだけを添える", () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`);
    const { runTests } = fakeTests({ passed: false, output: lines.join("\n") });
    const check = () => breakCheck(runTests, toLessOrEqual, ["a.test.ts"]);
    expect(check).toThrow("line 100");
    expect(check).not.toThrow(/line 1\n/);
  });

  it("テストを流す途中で失敗しても、ファイルを元に戻す", () => {
    const runTests = () => {
      throw new Error("interrupted");
    };
    expect(() => breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toThrow("interrupted");
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it.each([
    ["ない", "<="],
    ["何か所もある", "t"],
  ])("探す文字が%sときは、壊さずに止める", (_, search) => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    expect(() => breakCheck(runTests, { file, search, replace: "x" }, ["a.test.ts"])).toThrow(
      "not once",
    );
    expect(seen).toEqual([]);
  });

  it("壊すファイルがなければ、テストを流さずに止める", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    const missing = { ...toLessOrEqual, file: join(dir, "missing.ts") };
    expect(() => breakCheck(runTests, missing, ["a.test.ts"])).toThrow("ENOENT");
    expect(seen).toEqual([]);
    expect(existsSync(missing.file)).toBe(false);
  });

  it("置き換える文字は、そのまま入れる($ を置き換えの記号として読まない)", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    breakCheck(runTests, { file, search: "<", replace: "$&$&" }, ["a.test.ts"]);
    expect(seen).toEqual(["a.test.ts: export const limit = a $&$& b;\n"]);
  });
});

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
    const { report, allCaught } = checkList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { file, search: "a <", replace: "a >", tests: ["a.test.ts"] },
      { file, search: "b;", replace: "c;", tests: ["a.test.ts"] },
      { file, search: "<=", replace: "x", tests: ["a.test.ts"] },
    ]);
    expect(report.split("\n")).toEqual([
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

  it("どれもテストが見つければ、全て見つけたとする", () => {
    const runTests = byContent({
      "export const limit = a <= b;\n": FAILED,
      "export const limit = a > b;\n": FAILED,
    });
    const { report, allCaught } = checkList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { file, search: "<", replace: ">", tests: ["a.test.ts"] },
    ]);
    expect(report).toMatch(/\n2 breaks: 2 caught, 0 not caught, 0 not run$/);
    expect(allCaught).toBe(true);
  });

  it.each([
    ["見つからない", { passed: true, output: " Tests  4 passed (4)" }],
    ["試せない", { passed: false, output: "Error: Transform failed" }],
  ])("1つでも%sものがあれば、全て見つけたとはしない", (_, last) => {
    let runs = 0;
    const runTests = () => (++runs === 1 ? { passed: false, output: FAILED } : last);
    const { allCaught } = checkList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["b.test.ts"] },
    ]);
    expect(allCaught).toBe(false);
  });

  it("壊し方ごとに、そのテストを流す", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    checkList(runTests, [
      { ...toLessOrEqual, tests: ["a.test.ts", "b.test.ts"] },
      { file, search: "b", replace: "c", tests: ["c.test.ts"] },
    ]);
    expect(seen).toEqual([
      "a.test.ts b.test.ts: export const limit = a <= b;\n",
      "c.test.ts: export const limit = a < c;\n",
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

  // テストを流す代わりに、流したコマンドとその時のファイルの中身を覚え、決めた結果を返す(配列なら、流した回ごとに順に)
  function vitestShell(results: Attempt | Attempt[]): Shell & { seen: string[] } {
    const seen: string[] = [];
    const left = Array.isArray(results) ? [...results] : undefined;
    const attempt = (command: string, args: string[]) => {
      seen.push(`${[command, ...args].join(" ")}: ${readFileSync(file, "utf8")}`);
      return left ? left.shift()! : (results as Attempt);
    };
    return { ...fakeShell([]), attempt, seen };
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

  it("壊し方を1つ渡し、試せなければ、理由を出して 2 で終わる", () => {
    const shell = vitestShell(CAUGHT);
    expect(main([file, "<=", "<", "a.test.ts"], shell)).toBe(2);
    expect(shell.seen).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(`'<=' occurs 0 times in ${file}, not once`);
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
      "npx vitest run b.test.ts c.test.ts: export const limit = a < c;\n",
    ]);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringMatching(/\n2 breaks: 2 caught, 0 not caught, 0 not run$/),
    );
  });

  it("--list の壊し方を、テストが見つけなければ、1 で終わる", () => {
    const listFile = writeList([{ ...toLessOrEqual, tests: ["a.test.ts"] }]);
    expect(main(["--list", listFile], vitestShell(MISSED))).toBe(1);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringMatching(/\n1 break: 0 caught, 1 not caught, 0 not run$/),
    );
  });

  it("--list の途中で止められれば(Ctrl-C)、残りは試さずに、1 で終わる", () => {
    const listFile = writeList([
      { ...toLessOrEqual, tests: ["a.test.ts"] },
      { ...toLessOrEqual, tests: ["b.test.ts"] },
    ]);
    const shell = vitestShell([{ ...CAUGHT, stopped: true }, CAUGHT]);
    expect(main(["--list", listFile], shell)).toBe(1);
    expect(shell.seen).toHaveLength(1);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("stopped during this break"));
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("stopped before this break"));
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
