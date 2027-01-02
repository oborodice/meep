// <file> の中の <search>(1か所だけ)を <replace> に置き換えて壊し、テストを流して、元に戻す。
// テストが落ちれば、そのテストは壊れたコードを見つけられる。--list は、壊し方の一覧を1つずつ試す。
// 壊さなくても落ちるものは、何も示さないので、数えずに別に出す
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { readArgs, showUsage } from "./args.ts";
import { failureText, printFailure } from "./failure.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = [
  "usage: node scripts/break-check.ts <file> <search> <replace> <test-file>…",
  "       node scripts/break-check.ts --list <breaks.json>",
  "       node scripts/break-check.ts --help",
  '  <breaks.json>: [{ "file": <file>, "search": <search>, "replace": <replace>, "tests": [<test-file>, …] }, …]',
  "  a <search> or <replace> that starts with -: put -- before the arguments",
  "  a <test-file> is a whole file that Vitest runs, without a line, or a folder with one; anything else stops the script before the first break.",
  "  Vitest also runs the tests elsewhere whose path holds it, as scripts/a.test.ts is in lib/scripts/a.test.ts: see what failed",
  "  keep each break valid code: one that keeps the tests from running, such as one that doesn't parse, is reported as not run, not as caught",
  "  a break that makes the tests hang: stop Vitest's worker (the node process at full load); it counts as caught",
  "  what fails without a break too doesn't count: to see it, the tests run once more without one (once for a whole list,",
  "  and again for a break's own tests when Vitest gives up on a file of the list). Such a test shows nothing until it passes",
  "  run it in a copy of the project, such as a git worktree, and build nothing there meanwhile: the break would be in the build",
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

export type RunTests = (testFiles: string[]) => TestRun;

// failed は、壊したために落ちたテストやエラー。ignored は、落ちたが、壊さなくても落ちるので、数えないもの
type Outcome =
  | { caught: true; failed: string[]; ignored: string[] }
  | { caught: false; ignored: string[] };

// テストを流して落ちたもの。どれも Vitest の出力の1行で、壊さずに流したときの行と比べられる
interface Failures {
  tests: string[];
  // テストを始められなかったファイルや組(読めないファイルと、フックの失敗)
  suites: string[];
  // 終わらないコードでは、テストを動かすプロセスごと、外から止めるしかない。テストは落ちたと数えられないが、CI でも通らない
  cutOff: string[];
  // どのテストも受け止めなかったエラー(Promise の失敗と、タイマーやイベントの処理の中の例外)の、見出しと初めの行と、
  // その間に動いていたテストのファイル(同じ言葉のエラーが、別のファイルでも出ることがある)。
  // テストが全て通っても、Vitest は失敗で終わるため、CI でも通らない。見出しの Error は、画面で動くテストの例外
  unhandled: string[];
}

// 出力の中の、始められなかったものの節。落ちたテストの節の前か、終わりまで
const SUITES = /^⎯+ Failed Suites \d+ ⎯+\n[\s\S]*?(?=^⎯+ Failed Tests |(?![\s\S]))/m;
// 受け止められなかったエラーの1つ: 見出し、初めの行、次の区切りまでの残り
const UNHANDLED =
  /^⎯+ (Unhandled Rejection|Uncaught Exception|Error) ⎯+\n(.*)([\s\S]*?)(?=^⎯|(?![\s\S]))/gm;
// 待たれない import() の先が読めなかったときの言葉(Node.js で動くテストと、画面で動くテスト)
const NOT_LOADED = /Transform failed|Failed to fetch dynamically imported module/;

function failuresIn(output: string): Failures {
  const failLines = (text: string) => text.split("\n").filter((line) => line.startsWith(" FAIL "));
  const suites = output.match(SUITES)?.[0] ?? "";
  const errors = output.matchAll(UNHANDLED);
  return {
    tests: failLines(output.replace(suites, "")),
    suites: failLines(suites),
    cutOff: output.match(/(?<=^Caused by: Error: )Worker exited unexpectedly.*/gm) ?? [],
    unhandled: [...errors].map(([, kind, error, rest = ""]) => {
      const file = rest.match(/^This error originated in "(.+)" test file/m)?.[1];
      return `${kind}: ${error}${file === undefined ? "" : ` (${file})`}`;
    }),
  };
}

// Vitest 自身が、どれかのファイルを流せなかったか(ブラウザを開けない、テストの間に画面が読み込み直された等)。
// そのファイルのテストは、出力のどこにも出ない。プロセスごと止められたものは、cutOff に数える
const isIncomplete = (output: string, { cutOff }: Failures): boolean =>
  (output.match(/^⎯+ Unhandled Error ⎯+$/gm) ?? []).length > cutOff.length;

function didNotRun(output: string, reason: string): Error {
  const end = output.trimEnd().split("\n").slice(-SHOWN_LINES).join("\n");
  return new Error(`${end}\n${reason}`);
}

// 壊さずに流しても落ちるものを、そのテストのファイルを渡すと返す関数。流すのは、初めて要るときの1度だけ:
// 落ちるものがない間は、比べるものがない。all(一覧の全部のテスト)をまとめて1度に流し、
// 流せないファイルが混じっていれば、ほかの壊し方を巻き添えにしないよう、渡されたファイルだけで流し直す
export function failingAnyway(
  runTests: RunTests,
  all: string[],
): (testFiles: string[]) => string[] {
  const results = new Map<string, string[] | Error>();
  const resultOf = (testFiles: string[]): string[] | Error => {
    const files = [...new Set(testFiles)];
    const key = files.join("\n");
    const known = results.get(key);
    if (known) return known;
    const { passed, output } = runTests(files);
    const failures = failuresIn(output);
    const lines = Object.values(failures).flat();
    const result =
      passed || (lines.length > 0 && !isIncomplete(output, failures))
        ? lines
        : didNotRun(
            output,
            "the tests didn't run without the break, so there is nothing to compare with",
          );
    results.set(key, result);
    return result;
  };
  return (testFiles) => {
    const together = resultOf(all);
    const result = together instanceof Error ? resultOf(testFiles) : together;
    if (result instanceof Error) throw result;
    return result;
  };
}

// file を壊してテストを流し、元に戻す
function runBroken(
  runTests: RunTests,
  { file, search, replace }: Break,
  testFiles: string[],
): TestRun {
  const original = readFileSync(file, "utf8");
  const count = original.split(search).length - 1;
  if (count !== 1) throw new Error(`'${search}' occurs ${count} times in ${file}, not once`);

  // 置き換える文字の $ を、置き換えの記号として読ませない
  writeFileSync(
    file,
    original.replace(search, () => replace),
  );
  try {
    return runTests(testFiles);
  } finally {
    writeFileSync(file, original);
  }
}

// anyway は failingAnyway の返す関数。壊したファイルを元に戻してから呼ぶ
export function breakCheck(
  runTests: RunTests,
  anyway: (testFiles: string[]) => string[],
  toBreak: Break,
  testFiles: string[],
): Outcome {
  const { passed, output } = runBroken(runTests, toBreak, testFiles);
  if (passed) return { caught: false, ignored: [] };

  const all = failuresIn(output);
  const lines = Object.values(all).flat();
  // 同じ行が、壊さずに流したときより多く出ていれば(同じ名前のテスト等)、多い分は壊したため
  const known = lines.length > 0 ? [...anyway(testFiles)] : [];
  const ignored: string[] = [];
  const fresh = (failures: string[]) =>
    failures.filter((line) => {
      const at = known.indexOf(line);
      if (at === -1) return true;
      ignored.push(...known.splice(at, 1));
      return false;
    });
  const tests = fresh(all.tests);
  const suites = fresh(all.suites);
  const cutOff = fresh(all.cutOff);
  const unhandled = fresh(all.unhandled);

  if (tests.length > 0 || cutOff.length > 0) {
    return { caught: true, failed: [...suites, ...tests, ...cutOff], ignored };
  }
  // 読めないファイルは、テストが落ちたのではなく、流れなかっただけ
  const ran =
    /Tests +.*\d+ (passed|failed)/.test(output) &&
    suites.length === 0 &&
    !unhandled.some((line) => NOT_LOADED.test(line)) &&
    !isIncomplete(output, all);
  if (ran && unhandled.length > 0) return { caught: true, failed: unhandled, ignored };
  if (ran && ignored.length > 0) return { caught: false, ignored };
  if (isIncomplete(output, all)) {
    throw didNotRun(
      output,
      "Vitest couldn't run one of the files; see whether it runs without the break",
    );
  }
  if (ignored.length === lines.length && lines.length > 0) {
    throw didNotRun(output, "the tests don't run without the break either");
  }
  throw didNotRun(
    output,
    "the tests didn't run with the break; keep it valid JavaScript, unless a hook failed",
  );
}

// 壊さなくても落ちるので数えなかったものを、断って出す
function ignoredReport(ignored: string[]): string[] {
  if (ignored.length === 0) return [];
  return ["not counted, since these fail without a break too:", ...new Set(ignored)];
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

// 一覧の壊し方を順に試し、1つごとに 1 行(見つけたなら落ちたテストかエラーも)と、最後に、数えなかったものと数を出す。
// 1つの結果は、分かり次第出す(時間切れで止められても、そこまでの結果が残るように)。
// 試せなかったもの(探す文字が1か所でない、テストが流れなかった)も、止めずに次へ進む。どれもテストが見つけたかを返す
export function checkList(runTests: RunTests, list: ListedBreak[]): boolean {
  const anyway = failingAnyway(
    runTests,
    list.flatMap(({ tests }) => tests),
  );
  const print = (...lines: string[]) => console.log(lines.join("\n"));
  const ignored: string[] = [];
  const counts = { caught: 0, "not caught": 0, "not run": 0 };
  for (const { tests, ...listed } of list) {
    const label = `${listed.file}: ${JSON.stringify(listed.search)} -> ${JSON.stringify(listed.replace)}`;
    let outcome: Outcome;
    try {
      outcome = breakCheck(runTests, anyway, listed, tests);
    } catch (error) {
      counts["not run"]++;
      const message = failureText(error);
      print(`not run: ${label}`, ...message.split("\n").map((line) => `    ${line}`));
      continue;
    }
    ignored.push(...outcome.ignored);
    if (outcome.caught) {
      counts.caught++;
      print(`caught: ${label}`, ...outcome.failed);
    } else {
      counts["not caught"]++;
      print(`NOT CAUGHT: ${label}`);
    }
  }
  const total = Object.entries(counts).map(([result, count]) => `${count} ${result}`);
  print(
    ...ignoredReport(ignored),
    `${list.length} break${list.length === 1 ? "" : "s"}: ${total.join(", ")}`,
  );
  return counts.caught === list.length;
}

// Ctrl-C はテストにも届き、テストはそこで止まる。
// Vitest は、出力を画面に出さないときも色を付けるため、行の始まりで見分けられるように色を外す
function runVitest(shell: Shell, testFiles: string[]): TestRun {
  const { succeeded, output, stopped } = shell.attempt("npx", ["vitest", "run", ...testFiles]);
  if (stopped) throw new Error("stopped during this break");
  return { passed: succeeded, output: stripVTControlCharacters(output) };
}

// Vitest は、どのテストにも合わない道のり(書き間違い、テストでないファイル、リンクの先)を、黙って飛ばす。
// 残りのテストが通ると、壊したのに見つけなかったように見えるので、テストのファイルか、そのあるフォルダでないものがあれば、壊す前に止める。
// 名前の一部や、後ろの :<行> は、Vitest は受け取るが、渡した人の思うテストがあるのかを確かめられないため、通さない
function refuseUnknownTests(shell: Shell, testFiles: string[]): void {
  // 空の名前があると、Vitest は全部のテストを流すか、言葉にならないエラーで止まる
  if (testFiles.includes("")) throw new Error("The name of a test file is empty");
  const paths = [...new Set(testFiles)];
  // --json は最後に置く。後ろに言葉があると、Vitest はそれを書き出すファイルの名前と読み、そのファイルを上書きする
  const answer = shell.read("npx", ["vitest", "list", "--filesOnly", ...paths, "--json"]);
  const listed: { file: string }[] = JSON.parse(answer);
  const holdsTest = (path: string) =>
    listed.some(({ file }) => file === path || file.startsWith(`${path}/`));
  const unknown = paths.filter((path) => !holdsTest(resolve(path)));
  if (unknown.length > 0) {
    throw new Error(
      `Not a test file that Vitest runs, nor a folder with one: ${unknown.join(", ")}`,
    );
  }
}

// 壊し方を1つ試す。見つからなければ 1、試せなければ 2
function checkOne(
  shell: Shell,
  [file, search, replace, ...testFiles]: [string, string, string, ...string[]],
): number {
  try {
    refuseUnknownTests(shell, testFiles);
    const runTests = (tests: string[]) => runVitest(shell, tests);
    const outcome = breakCheck(
      runTests,
      failingAnyway(runTests, testFiles),
      { file, search, replace },
      testFiles,
    );
    const result = outcome.caught
      ? ["caught: the test run fails with the break", ...outcome.failed]
      : ["NOT CAUGHT: nothing fails because of the break"];
    console.log([...result, ...ignoredReport(outcome.ignored)].join("\n"));
    return outcome.caught ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 2;
  }
}

// 一覧を試す。どれかが見つからないか試せなければ 1、一覧が読めないか、テストのファイルでもフォルダでもないものがあれば 2
function checkListFile(shell: Shell, listFile: string): number {
  let list: ListedBreak[];
  try {
    list = readList(readFileSync(listFile, "utf8"));
    refuseUnknownTests(
      shell,
      list.flatMap(({ tests }) => tests),
    );
  } catch (error) {
    printFailure(error);
    return 2;
  }
  // 止められたら、残りは試さない
  let stopped = false;
  const allCaught = checkList((testFiles) => {
    if (stopped) throw new Error("stopped before this break");
    try {
      return runVitest(shell, testFiles);
    } catch (error) {
      stopped = true;
      throw error;
    }
  }, list);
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
