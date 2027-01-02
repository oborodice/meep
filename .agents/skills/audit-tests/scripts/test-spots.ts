// テストのうち、通っても確かめたことにならないかもしれない所を、種類ごとに並べる
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  isTest,
  readCode,
  readSource,
  type CodeFile,
} from "../../audit/scripts/code/code-files.ts";
import { type ImportedPath, importedPathIn } from "../../audit/scripts/code/import-paths.ts";

const USAGE = `usage: node <skills>/audit-tests/scripts/test-spots.ts
Lists places in the tests and their helpers to look at one by one: what Oxlint's rules for tests
report, fixed waits, weak checks, checks of how the code is built, guards switched off, and which
modules are replaced in how many files.`;

// 決まりとしては入れていない Oxlint の規則: 合っていても当たるため、1つずつ見る
const LINT_RULES = [
  "expect-expect",
  "no-conditional-expect",
  "no-standalone-expect",
  "no-commented-out-tests",
  "valid-expect",
  "require-awaited-expect-poll",
  "require-to-throw-message",
];

// 見なくてよいもの: .agents/skills/ と同じファイルを指すリンクの下と、Vitest の expect が2つ目に取る説明
const EXPECTED = /^\.claude\/|Expect takes at most 1 argument/;

// 確かめを止める書き方(@ts-expect-error 等)は、コメントでも出す
const COMMENT = /^\/\/(?!\s*(?:@ts-|oxlint-disable))/;

const SPOTS: { title: string; pattern: RegExp }[] = [
  { title: "Waits for a fixed time", pattern: /\bsetTimeout\(|\bwaitForTimeout\(/ },
  {
    title: "Checks that pass for many values",
    pattern:
      /(?<!\.not)\.(?:toBeTruthy|toBeFalsy|toBeDefined|toHaveBeenCalled|toThrow)\(\)|expect\.any(?:thing)?\(/,
  },
  { title: "Counts calls", pattern: /\.toHaveBeenCalledTimes\(|\.mock\.calls\.length/ },
  {
    title: "Reads class names or styles",
    pattern: /\.toHaveClass\(|\.classList\b|expect\([^)]*\.(?:className|style)\b/,
  },
  {
    title: "Switches a guard off",
    pattern: /\ballowFocusLoss\(|spyOn\(console, "warn"\)|@ts-|oxlint-disable/,
  },
];

// Oxlint は、見つけたものがあると失敗で終わる。その出力と、動かなかったときの出力を見分けるため、行の形で選ぶ
function lintLines(shell: Shell): string[] {
  const { succeeded, output } = shell.attempt("npx", [
    "--no",
    "--",
    "oxlint",
    "--vitest-plugin",
    "--allow=all",
    ...LINT_RULES.map((rule) => `--deny=vitest/${rule}`),
    "--format=unix",
  ]);
  const found = output.split("\n").filter((line) => /\/vitest\([\w-]+\)\]$/.test(line));
  if (!succeeded && found.length === 0) throw new Error(`oxlint didn't run:\n${output.trimEnd()}`);
  return found.filter((line) => !EXPECTED.test(line));
}

function show(title: string, lines: string[]): void {
  console.log(`${title}: ${lines.length}`);
  for (const line of lines) console.log(`  ${line}`);
  console.log("");
}

// 差し替えたモジュールごとに、差し替えたファイル。リポジトリの外のもの(node:fs 等)は、書いたままの名前で出す
function replacedModules(files: CodeFile[], importedPath: ImportedPath): string[] {
  const users = new Map<string, string[]>();
  for (const { path, source } of files)
    for (const [, target] of source.matchAll(/\bvi\.mock\(\s*(?:import\()?"([^"]+)"/g)) {
      const module = importedPath(path, target) ?? target;
      users.set(module, [...(users.get(module) ?? []), path]);
    }
  return [...users]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([module, paths]) => `${module}: ${paths.join(", ")}`);
}

// pattern に合う行を、コメントを除いて挙げる
const linesLike = (tests: CodeFile[], pattern: RegExp): string[] =>
  tests.flatMap(({ path, source }) =>
    source
      .split("\n")
      .map((line, i) => ({ line: line.trim(), place: `${path}:${i + 1}` }))
      .filter(({ line }) => pattern.test(line) && !COMMENT.test(line))
      .map(({ line, place }) => `${place}: ${line}`),
  );

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const code = readCode(shell, readFile);
    const tests = code.filter(({ path }) => isTest(path));
    show("Reported by Oxlint's rules for tests", lintLines(shell));
    for (const { title, pattern } of SPOTS) show(title, linesLike(tests, pattern));
    show(
      "Modules replaced with vi.mock",
      replacedModules(tests, importedPathIn(new Set(code.map(({ path }) => path)), readFile)),
    );
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
