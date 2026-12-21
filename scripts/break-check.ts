// 使い方: node scripts/break-check.ts <file> <search> <replace> <test-file>…
// <file> の中の <search>(1か所だけ)を <replace> に置き換えて壊し、テストを流して、元に戻す。
// テストが落ちれば、そのテストは壊れたコードを見つけられる
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { realShell } from "./shell.ts";

const USAGE = "usage: node scripts/break-check.ts <file> <search> <replace> <test-file>…";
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
  // 読めないファイルは、テストが落ちたのではなく、流れなかっただけ
  if (!/Tests +.*\d+ failed/.test(run.output)) {
    const end = run.output.trimEnd().split("\n").slice(-SHOWN_LINES).join("\n");
    throw new Error(`${end}\nthe tests didn't run with the break; keep it valid JavaScript`);
  }
  // どのテストが見つけたか
  return {
    caught: true,
    failed: run.output.split("\n").filter((line) => line.startsWith(" FAIL ")),
  };
}

function runVitest(testFiles: string[]): TestRun {
  const { succeeded, output } = realShell.attempt("npx", ["vitest", "run", ...testFiles]);
  return { passed: succeeded, output };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, search, replace, ...testFiles] = process.argv.slice(2);
  if (file === undefined || search === undefined || replace === undefined || !testFiles.length) {
    console.error(USAGE);
    process.exit(2);
  }
  // 途中で止めても(Ctrl-C)、すぐには終わらず、テストの後にファイルを元に戻してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  try {
    const outcome = breakCheck(runVitest, { file, search, replace }, testFiles);
    if (!outcome.caught) {
      console.log("NOT CAUGHT: the tests pass with the break");
      process.exit(1);
    }
    console.log(["caught: the tests fail with the break", ...outcome.failed].join("\n"));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
}
