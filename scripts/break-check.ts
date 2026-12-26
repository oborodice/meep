// <file> の中の <search>(1か所だけ)を <replace> に置き換えて壊し、テストを流して、元に戻す。
// テストが落ちれば、そのテストは壊れたコードを見つけられる。--list は、壊し方の一覧を1つずつ試す
import { readFileSync, writeFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";
import { readArgs, showUsage } from "./args.ts";
import { failureText, printFailure } from "./failure.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = [
  "usage: node scripts/break-check.ts <file> <search> <replace> <test-file>…",
  "       node scripts/break-check.ts --list <breaks.json>",
  "       node scripts/break-check.ts --help",
  '  <breaks.json>: [{ "file": <file>, "search": <search>, "replace": <replace>, "tests": [<test-file>, …] }, …]',
  "  a break that makes the tests hang: stop Vitest's worker (the node process at full load); it counts as caught",
].join("\n");
// 読めないファイルを流したときに、どこで止まったかが分かるだけの行数
const SHOWN_LINES = 20;

export interface TestRun {
  passed: boolean;
  output: string;
}

// <file> の中の <search> を <replace> に置き換える
export interface Break {
  file: string;
  search: string;
  replace: string;
}

export type Outcome = { caught: true; failed: string[] } | { caught: false };

// 待たれない import() の先が読めなかったときの言葉(Node.js で動くテストと、画面で動くテスト)
const NOT_LOADED = /Transform failed|Failed to fetch dynamically imported module/;

// どのテストも受け止めなかったエラー(Promise の失敗と、タイマーやイベントの処理の中の例外)の、見出しと初めの行。
// テストが全て通っても、Vitest は失敗で終わるため、CI でも通らない。見出しの Error は、画面で動くテストの例外。
// 読めないファイルや落ちたテストがあれば、そちらで決まるため、ないものとする
function unhandledErrors(output: string): string[] {
  if (/Test Files +.*\d+ failed/.test(output) || !/Tests +.*\d+ passed/.test(output)) return [];
  const errors = output.matchAll(/^⎯+ (Unhandled Rejection|Uncaught Exception|Error) ⎯+\n(.*)/gm);
  const lines = [...errors].map(([, kind, error]) => `${kind}: ${error}`);
  return lines.some((line) => NOT_LOADED.test(line)) ? [] : lines;
}

export function breakCheck(
  runTests: (testFiles: string[]) => TestRun,
  { file, search, replace }: Break,
  testFiles: string[],
): Outcome {
  const original = readFileSync(file, "utf8");
  const count = original.split(search).length - 1;
  if (count !== 1) throw new Error(`'${search}' occurs ${count} times in ${file}, not once`);

  // 置き換える文字の $ を、置き換えの記号として読ませない
  writeFileSync(
    file,
    original.replace(search, () => replace),
  );
  let run: TestRun;
  try {
    run = runTests(testFiles);
  } finally {
    writeFileSync(file, original);
  }
  if (run.passed) return { caught: false };
  // 終わらないコードでは、テストを動かすプロセスごと、外から止めるしかない。テストは落ちたと数えられないが、CI でも通らない
  const cutOff = run.output.match(/(?<=^Caused by: Error: )Worker exited unexpectedly.*/gm) ?? [];
  const unhandled = unhandledErrors(run.output);
  // 読めないファイルは、テストが落ちたのではなく、流れなかっただけ
  if (cutOff.length === 0 && unhandled.length === 0 && !/Tests +.*\d+ failed/.test(run.output)) {
    const end = run.output.trimEnd().split("\n").slice(-SHOWN_LINES).join("\n");
    throw new Error(
      `${end}\nthe tests didn't run with the break; keep it valid JavaScript, unless a hook failed`,
    );
  }
  // どのテスト・エラーが見つけたか
  return {
    caught: true,
    failed: [
      ...run.output.split("\n").filter((line) => line.startsWith(" FAIL ")),
      ...cutOff,
      ...unhandled,
    ],
  };
}

// 一覧の1つ: 壊し方と、それを見つけるはずのテスト
interface ListedBreak extends Break {
  tests: string[];
}

const isText = (value: unknown) => typeof value === "string";

// 一覧の JSON を読む。形が違えば、何番目のどこが違うかを添えて止める
export function readList(json: string): ListedBreak[] {
  const list: unknown = JSON.parse(json);
  if (!Array.isArray(list) || !list.length) throw new Error("the list must be a non-empty array");
  list.forEach((entry: Partial<Record<keyof ListedBreak, unknown>>, i) => {
    const fields = entry ?? {};
    const { tests } = fields;
    if (
      !isText(fields.file) ||
      !isText(fields.search) ||
      !isText(fields.replace) ||
      !Array.isArray(tests) ||
      !tests.length ||
      !tests.every(isText)
    ) {
      throw new Error(
        `entry ${i + 1} needs "file", "search" and "replace" as strings and "tests" as a non-empty array of strings`,
      );
    }
  });
  return list as ListedBreak[];
}

interface ListReport {
  report: string;
  // どれもテストが見つけたか
  allCaught: boolean;
}

// 一覧の壊し方を順に試し、1つごとに 1 行(見つけたなら落ちたテストかエラーも)と、最後に数を出す。
// 試せなかったもの(探す文字が1か所でない、テストが流れなかった)も、止めずに次へ進む
export function checkList(
  runTests: (testFiles: string[]) => TestRun,
  list: ListedBreak[],
): ListReport {
  const lines: string[] = [];
  const counts = { caught: 0, "not caught": 0, "not run": 0 };
  for (const { tests, ...listed } of list) {
    const label = `${listed.file}: ${JSON.stringify(listed.search)} -> ${JSON.stringify(listed.replace)}`;
    let outcome: Outcome;
    try {
      outcome = breakCheck(runTests, listed, tests);
    } catch (error) {
      counts["not run"]++;
      const message = failureText(error);
      lines.push(`not run: ${label}`, ...message.split("\n").map((line) => `    ${line}`));
      continue;
    }
    if (outcome.caught) {
      counts.caught++;
      lines.push(`caught: ${label}`, ...outcome.failed);
    } else {
      counts["not caught"]++;
      lines.push(`NOT CAUGHT: ${label}`);
    }
  }
  const total = Object.entries(counts).map(([result, count]) => `${count} ${result}`);
  lines.push(`${list.length} break${list.length === 1 ? "" : "s"}: ${total.join(", ")}`);
  return { report: lines.join("\n"), allCaught: counts.caught === list.length };
}

// Ctrl-C はテストにも届き、テストはそこで止まる。
// Vitest は、出力を画面に出さないときも色を付けるため、行の始まりで見分けられるように色を外す
function runVitest(shell: Shell, testFiles: string[]): TestRun {
  const { succeeded, output, stopped } = shell.attempt("npx", ["vitest", "run", ...testFiles]);
  if (stopped) throw new Error("stopped during this break");
  return { passed: succeeded, output: stripVTControlCharacters(output) };
}

// 壊し方を1つ試す。見つからなければ 1、試せなければ 2
function checkOne(
  shell: Shell,
  [file, search, replace, ...testFiles]: [string, string, string, ...string[]],
): number {
  try {
    const outcome = breakCheck(
      (tests) => runVitest(shell, tests),
      { file, search, replace },
      testFiles,
    );
    if (!outcome.caught) {
      console.log("NOT CAUGHT: the tests pass with the break");
      return 1;
    }
    console.log(["caught: the test run fails with the break", ...outcome.failed].join("\n"));
    return 0;
  } catch (error) {
    printFailure(error);
    return 2;
  }
}

// 一覧を試す。どれかが見つからないか試せなければ 1、一覧が読めなければ 2
function checkListFile(shell: Shell, listFile: string): number {
  let list: ListedBreak[];
  try {
    list = readList(readFileSync(listFile, "utf8"));
  } catch (error) {
    printFailure(error);
    return 2;
  }
  // 止められたら、残りは試さない
  let stopped = false;
  const { report, allCaught } = checkList((testFiles) => {
    if (stopped) throw new Error("stopped before this break");
    try {
      return runVitest(shell, testFiles);
    } catch (error) {
      stopped = true;
      throw error;
    }
  }, list);
  console.log(report);
  return allCaught ? 0 : 1;
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs(
    { list: { type: "string" } },
    (parsed) =>
      parsed.values.list === undefined
        ? parsed.positionals.length >= 4
        : parsed.positionals.length === 0,
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { values, positionals } = read;
  // 一覧でなければ、引数は 4 つ以上ある
  if (values.list === undefined) {
    return checkOne(shell, positionals as [string, string, string, ...string[]]);
  }
  return checkListFile(shell, values.list);
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、テストの後にファイルを元に戻してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
