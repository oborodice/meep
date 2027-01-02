// テストのうち、通っても確かめたことにならないかもしれない所を、種類ごとに並べる
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { commandOf } from "../../working-rules/scripts/project.ts";
import { readSettings, type Settings } from "../../working-rules/scripts/settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { readCode, type CodeFile } from "../../audit/scripts/code/code-files.ts";
import { isTest, readSource } from "../../working-rules/scripts/files.ts";
import { type ImportedPath, importedPathIn } from "../../audit/scripts/code/import-paths.ts";

const USAGE = `usage: node <skills>/audit-tests/scripts/test-spots.ts
Lists places in the tests and their helpers to look at one by one: what Oxlint's rules for tests
report, fixed waits, weak checks, checks of how the code is built, guards switched off, and which
modules are replaced in how many files. When Oxlint doesn't run, prints the rest and ends with an error.`;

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
const COMMENT = /^\/\/(?!\s*(?:@ts-|(?:ox|es)lint-disable))/;

// guardSwitches は、確かめを切るために、そのプロジェクトのテストが呼ぶ関数の名前
const spotsIn = ({ guardSwitches = [] }: Settings): { title: string; pattern: RegExp }[] => [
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
    pattern: new RegExp(
      [
        ...guardSwitches.map((name) => `\\b${name}\\(`),
        'spyOn\\(console, "warn"\\)|@ts-|(?:ox|es)lint-disable',
      ].join("|"),
    ),
  },
];

// Oxlint は、見つけたものがあると失敗で終わる。その出力と、動かなかったときの出力を見分けるため、行の形で選ぶ
function lintLines(shell: Shell): string[] {
  const { succeeded, output } = shell.attempt(commandOf("oxlint"), [
    "--vitest-plugin",
    "--allow=all",
    ...LINT_RULES.map((rule) => `--deny=vitest/${rule}`),
    "--format=unix",
  ]);
  const found = output.split("\n").filter((line) => /\/vitest\([\w-]+\)\]$/.test(line));
  if (!succeeded && found.length === 0) throw new Error(output.trimEnd());
  return found.filter((line) => !EXPECTED.test(line));
}

// Oxlint がなくても、ほかの所は並べられるように、投げずに、足りないものと理由を出す。出せたかを返す
function showLint(shell: Shell): boolean {
  try {
    show("Reported by Oxlint's rules for tests", lintLines(shell));
    return true;
  } catch (error) {
    console.error(
      `Left out: what Oxlint's rules for tests report, such as tests without a check (${failureText(error)})`,
    );
    return false;
  }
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

export function main(
  args: string[],
  shell: Shell,
  readFile = readSource,
  settings = readSettings,
): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const code = readCode(shell, readFile);
    const tests = code.filter(({ path }) => isTest(path));
    const spots = spotsIn(settings());
    const isLinted = showLint(shell);
    for (const { title, pattern } of spots) show(title, linesLike(tests, pattern));
    show(
      "Modules replaced with vi.mock",
      replacedModules(tests, importedPathIn(new Set(code.map(({ path }) => path)), readFile)),
    );
    return isLinted ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
