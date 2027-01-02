// .oxlintrc.json が止めない import を並べる。止めるべきものかは決めない(スキル criteria の architecture の A1)
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { commandOf } from "../../working-rules/scripts/project.ts";
import {
  readSettings,
  type Settings,
  SETTINGS_FILE,
} from "../../working-rules/scripts/settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { codeFiles, listedPackages } from "../../audit/scripts/code/code-files.ts";
import {
  isTest,
  readIfThere,
  readSource,
  type ReadFile,
} from "../../working-rules/scripts/files.ts";

const USAGE = `usage: node <skills>/audit-architecture/scripts/lint-gaps.ts
Prints which imports .oxlintrc.json lets through: it writes files that import, for each code file that isn't a test
and for a new one in each folder, into a temporary folder, and runs oxlint there once. Each of them imports:
- by relative path: each code file at the root, and a new one in each folder at the top, for .agents/ also through
  .claude/skills/; of the folders that lintWithin in ${SETTINGS_FILE} names, each file and folder in them too
- by name: each package in package.json, and node:fs
A folder stands for the new file in it and for all of its files that aren't named elsewhere. Under it:
- "passes": what lint refuses in no spelling
- "passes only as": the spellings that pass while lint refuses another of the same thing; / is the root
Lint refuses the rest. It never sees import("…") in a type. That a rule stops circles isn't counted:
only the files written here form them.`;

const CONFIG = ".oxlintrc.json";
// .oxlintrc.json のどの指定も、名前を挙げていないファイル
const NEW_FILE = "new-file.ts";
const newFileBeside = (path: string): string => posix.join(dirname(path), NEW_FILE);

// 読み込まれるもの。spellings は書き方で、/ で始まるものは、リポジトリの一番上からの道のり
interface Target {
  name: string;
  spellings: string[];
}

function fileTarget(path: string): Target {
  const bare = `/${path.replace(/\.[cm]?[jt]sx?$/, "")}`;
  return { name: path, spellings: [bare, `${bare}.ts`, `${bare}.js`] };
}

// フォルダの名前だけを書くと、その index.ts を読み込む
const spellingsOf = (folder: string): string[] => [
  `/${folder}`,
  ...fileTarget(`${folder}/${NEW_FILE}`).spellings,
];

// スキルは、.claude/skills/ のリンクを通しても読み込める
const folderTarget = (path: string): Target => ({
  name: `${path}/`,
  spellings: [path, ...(path === ".agents" ? [".claude/skills"] : [])].flatMap(spellingsOf),
});

const packageTarget = (name: string): Target => ({ name, spellings: [name, `${name}/sub`] });

// within は、中のものも1つずつ試すフォルダ: 中のものどうしの読み込みに、決まりのある所
function targetsOf(
  files: readonly string[],
  packages: readonly string[],
  within: readonly string[],
): Target[] {
  const inside = files.flatMap((path) => {
    const [top, ...rest] = path.split("/");
    return within.includes(top) ? [top, posix.join(top, rest[0])] : [top];
  });
  const paths = [...new Set(inside)].sort();
  return [
    ...paths.map((path) => (files.includes(path) ? fileTarget(path) : folderTarget(path))),
    ...packages.map(packageTarget),
    { name: "node:fs", spellings: ["node:fs"] },
  ];
}

// from に spelling を書くときの、import の行き先
function specifierIn(from: string, spelling: string): string {
  if (!spelling.startsWith("/")) return spelling;
  const path = posix.relative(dirname(`/${from}`), spelling);
  return path.startsWith("..") ? path : `./${path}`;
}

// 1行に1つずつ書く。どの行が止められたかで、どの書き方かが分かる
function sourceOf(from: string, spellings: readonly string[]): string {
  const lines = spellings.map((spelling) => `import "${specifierIn(from, spelling)}";`);
  return from.endsWith(".svelte")
    ? `<script lang="ts">${lines.join("\n")}\n</script>`
    : lines.join("\n");
}

interface Diagnostic {
  code: string;
  filename: string;
  labels: { span: { line: number } }[];
}

// 止められた「ファイル:行」。リポジトリの外で動かすので、消し忘れても、途中で止めても、作業中のものに混ざらない
function refusedLines(shell: Shell, config: string, sources: Map<string, string>): Set<string> {
  const folder = mkdtempSync(join(tmpdir(), "lint-gaps-"));
  try {
    writeFileSync(join(folder, CONFIG), config);
    for (const [path, source] of sources) {
      mkdirSync(join(folder, dirname(path)), { recursive: true });
      writeFileSync(join(folder, path), source);
    }
    const { output } = shell.attempt(commandOf("oxlint"), ["--format=json"], folder);
    if (!output.startsWith("{"))
      throw new Error(`oxlint didn't run: ${output || "it was stopped"}`);
    const { diagnostics } = JSON.parse(output) as { diagnostics: Diagnostic[] };
    // どの規則が止めても、止めたことに変わりはない。輪だけは除く: ここで書いたファイルどうしが輪になるだけで、本物の import は輪にならないため
    const refusals = diagnostics.filter(({ code }) => code !== "import(no-cycle)");
    return new Set(
      refusals.flatMap(({ filename, labels }) =>
        labels.map(({ span }) => `${filename}:${span.line}`),
      ),
    );
  } finally {
    rmSync(folder, { recursive: true });
  }
}

// from が読み込めるもの。同じ結果のファイルは、同じ文になる
function describePassing(
  targets: readonly Target[],
  passes: (spelling: string) => boolean,
): string {
  const whole = targets.filter(({ spellings }) => spellings.every(passes));
  const partly = targets.filter((target) => !whole.includes(target));
  const lines = {
    passes: whole.map(({ name }) => name),
    "passes only as": partly.flatMap(({ spellings }) => spellings.filter(passes)),
  };
  return Object.entries(lines)
    .map(([title, names]) => `  ${title}: ${names.join(", ") || "(none)"}`)
    .join("\n");
}

const topOf = (path: string): string => path.split("/")[0];

function printGaps(shell: Shell, readFile: ReadFile, { lintWithin = [] }: Settings): void {
  const config = readIfThere(readFile, CONFIG);
  if (config === undefined) throw new Error(`there is no ${CONFIG} here to try out`);
  const every = codeFiles(shell);
  const files = every.filter((path) => !isTest(path));
  // テストしかないフォルダは、files には入らない
  const withCode = new Set(files.map(topOf));
  const onlyTests = [...new Set(every.map(topOf))].filter((folder) => !withCode.has(folder));
  const targets = targetsOf(
    [...files, ...onlyTests.map((folder) => `${folder}/${NEW_FILE}`)],
    listedPackages(readFile),
    lintWithin,
  );
  const spellings = targets.flatMap((target) => target.spellings);
  const newFiles = [...new Set(files.map(newFileBeside))];
  const sources = new Map(
    [...newFiles, ...files].map((path) => [path, sourceOf(path, spellings)] as const),
  );
  const refused = refusedLines(shell, config, sources);

  const resultOf = (from: string): string =>
    describePassing(
      targets,
      (spelling) => !refused.has(`${from}:${spellings.indexOf(spelling) + 1}`),
    );
  const unlikeFolder = files.filter((path) => resultOf(path) !== resultOf(newFileBeside(path)));
  for (const [result, from] of Map.groupBy([...newFiles, ...unlikeFolder], resultOf)) {
    const names = from.map((path) => (newFiles.includes(path) ? `${dirname(path)}/` : path));
    console.log(`${names.join(", ")}\n${result}`);
  }
}

export function main(
  args: string[],
  shell: Shell,
  readFile = readSource,
  settings = readSettings,
): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    printGaps(shell, readFile, settings());
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、oxlint が止まった後に、一時的なフォルダを消してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
