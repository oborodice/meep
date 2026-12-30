// コードを、よく変わるもの・大きいものから並べる。大きいこと自体は、指摘にならない
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import {
  foldersOf,
  isTest,
  MAX_FOLDER_FILES,
  readCode,
  readSource,
  type CodeFile,
} from "../../audit/scripts/code/code-files.ts";
import { functionsIn, type MeasuredFunction } from "../../audit/scripts/code/functions.ts";
import { codeLines } from "../../audit/scripts/code/tokens.ts";
import { child, literal, nameOf, type Node } from "../../audit/scripts/code/tree.ts";

const USAGE = `usage: node .claude/skills/audit-refactoring/scripts/measure.ts
Prints the files that change most often, the largest files, folders and functions, deeply nested
functions, and those with many or boolean parameters. Lines are counted without comments and blank
lines. Tests are left out.`;

// 大きさの順に並べる表の、行の数
export const SHOWN = 20;
// これより多い引数と、これ以上の重なりを出す
const MAX_PARAMS = 3;
const MIN_DEPTH = 3;

function isBoolean(param: Node): boolean {
  const target = param.type === "AssignmentPattern" ? child(param, "left") : param;
  const type = child(child(target, "typeAnnotation"), "typeAnnotation")?.type;
  return type === "TSBooleanKeyword" || /^(true|false)$/.test(literal(child(param, "right")) ?? "");
}

// これまでのコミットのうち、ファイルごとの、変えた数
function countCommits(shell: Shell): Map<string, number> {
  const counts = new Map<string, number>();
  for (const path of shell.read("git", ["log", "--format=", "--name-only"]).split("\n"))
    counts.set(path, (counts.get(path) ?? 0) + 1);
  return counts;
}

const largest = <T>(items: T[], size: (item: T) => number) =>
  items.toSorted((a, b) => size(b) - size(a)).slice(0, SHOWN);

function mostChanged(files: CodeFile[], commits: Map<string, number>): string[] {
  const changed = files.map(({ path }) => ({ path, count: commits.get(path) ?? 0 }));
  return largest(changed, ({ count }) => count).map(({ path, count }) => `${count} ${path}`);
}

function largestFiles(files: CodeFile[]): string[] {
  const sizes = files.map((file) => ({ path: file.path, lines: codeLines(file) }));
  return largest(sizes, ({ lines }) => lines).map(({ path, lines }) => `${lines} ${path}`);
}

const largeFolders = (files: CodeFile[]): string[] =>
  largest(foldersOf(files.map(({ path }) => path)), (folder) => folder.files)
    .filter((folder) => folder.files > MAX_FOLDER_FILES)
    .map((folder) => `${folder.files} ${folder.path}`);

const longestFunctions = (functions: MeasuredFunction[]) =>
  largest(functions, ({ lines }) => lines).map((f) => `${f.lines} ${f.place} ${f.name}`);

const deeplyNested = (functions: MeasuredFunction[]) =>
  functions.filter(({ depth }) => depth >= MIN_DEPTH).map((f) => `${f.depth} ${f.place} ${f.name}`);

const withManyParams = (functions: MeasuredFunction[]) =>
  functions
    .filter(({ params }) => params.length > MAX_PARAMS)
    .map((f) => `${f.params.length} ${f.place} ${f.name}`);

const booleanParams = (functions: MeasuredFunction[]) =>
  functions.flatMap((f) =>
    f.params.filter(isBoolean).map((param) => `${f.place} ${f.name}(${nameOf(param)})`),
  );

function printTable(title: string, rows: string[]): void {
  console.log(`${title}\n${rows.map((row) => `  ${row}\n`).join("")}`);
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const files = readCode(shell, readFile).filter(({ path }) => !isTest(path));
    const functions = files.flatMap(functionsIn);
    printTable("Files changed most often (commits)", mostChanged(files, countCommits(shell)));
    printTable("Largest files (lines of code)", largestFiles(files));
    printTable(`Folders over ${MAX_FOLDER_FILES} files, tests aside`, largeFolders(files));
    printTable(
      "Longest functions (lines of code, inner functions included)",
      longestFunctions(functions),
    );
    printTable(`Branches, loops and try nested ${MIN_DEPTH} deep or more`, deeplyNested(functions));
    printTable(`More than ${MAX_PARAMS} parameters`, withManyParams(functions));
    printTable("Boolean parameters", booleanParams(functions));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
