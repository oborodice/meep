// コードを、よく変わるもの・大きいものから並べる。大きいこと自体は、指摘にならない
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import {
  isTest,
  lineAt,
  readCode,
  readSource,
  type CodeFile,
} from "../../audit/scripts/code-files.ts";
import { tokensOf } from "../../audit/scripts/tokens.ts";
import {
  child,
  children,
  isFunction,
  literal,
  nameOf,
  text,
  treeOf,
  visit,
  type Node,
} from "../../audit/scripts/tree.ts";

const USAGE = `usage: node .claude/skills/audit-refactoring/scripts/measure.ts
Prints the files that change most often, the largest files and functions, deeply nested functions,
and those with many or boolean parameters. Lines are counted without comments and blank lines.
Tests are left out.`;

// 大きさの順に並べる表の、行の数
export const SHOWN = 20;
// これより多い引数と、これ以上の重なりを出す
const MAX_PARAMS = 3;
const MIN_DEPTH = 3;

const BRANCHES = new Set([
  "IfStatement",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
  "SwitchStatement",
  "TryStatement",
]);

interface Measured {
  place: string;
  name: string;
  lines: number;
  depth: number;
  params: Node[];
}

// 関数を置いた所から、呼び名を付ける
function functionName(node: Node, parent: Node | undefined): string {
  const holder = parent?.type === "CallExpression" ? child(parent, "callee") : undefined;
  if (holder)
    return `(given to ${nameOf(holder) ?? text(child(holder, "property"), "name") ?? "a call"})`;
  return (
    nameOf(child(node, "id")) ??
    nameOf(child(parent, "id")) ??
    text(child(parent, "key"), "name") ??
    "(no name)"
  );
}

// 分かれ道・繰り返しが、いくつ重なっているか。else if は深くせず、中の関数は、その関数で数える
function depthOf(body: Node): number {
  let deepest = 0;
  for (const { node, parents } of visit(body)) {
    if (!BRANCHES.has(node.type) || parents.some(isFunction)) continue;
    const around = [...parents, node].filter(
      (inner, i, all) => BRANCHES.has(inner.type) && child(all[i - 1], "alternate") !== inner,
    );
    deepest = Math.max(deepest, around.length);
  }
  return deepest;
}

function functionsIn(file: CodeFile): Measured[] {
  const starts = tokensOf(file.source).map(({ start }) => ({
    start,
    line: lineAt(file.source, start),
  }));
  const linesIn = ({ start, end }: Node) =>
    new Set(starts.filter((token) => token.start >= start && token.start < end).map((t) => t.line))
      .size;
  return treeOf(file)
    .roots.flatMap((root) => [...visit(root)])
    .flatMap(({ node, parents }) => {
      const body = child(node, "body");
      if (!isFunction(node) || !body) return [];
      return {
        place: `${file.path}:${lineAt(file.source, node.start)}`,
        name: functionName(node, parents.at(-1)),
        lines: linesIn(node),
        depth: depthOf(body),
        params: children(node, "params"),
      };
    });
}

function isBoolean(param: Node): boolean {
  const target = param.type === "AssignmentPattern" ? child(param, "left") : param;
  const type = child(child(target, "typeAnnotation"), "typeAnnotation")?.type;
  return type === "TSBooleanKeyword" || /^(true|false)$/.test(literal(child(param, "right")) ?? "");
}

const codeLines = ({ source }: CodeFile) =>
  new Set(tokensOf(source).map(({ start }) => lineAt(source, start))).size;

// これまでのコミットのうち、ファイルごとの、変えた数
function countCommits(shell: Shell): Map<string, number> {
  const counts = new Map<string, number>();
  for (const path of shell.read("git", ["log", "--format=", "--name-only"]).split("\n"))
    counts.set(path, (counts.get(path) ?? 0) + 1);
  return counts;
}

function printTable(title: string, rows: string[]): void {
  console.log(`${title}\n${rows.map((row) => `  ${row}\n`).join("")}`);
}

const largest = <T>(items: T[], size: (item: T) => number) =>
  items.toSorted((a, b) => size(b) - size(a)).slice(0, SHOWN);

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const files = readCode(shell, readFile).filter(({ path }) => !isTest(path));
    const functions = files.flatMap(functionsIn);
    const sizes = files.map((file) => ({ path: file.path, lines: codeLines(file) }));
    const commits = countCommits(shell);
    const changed = files.map(({ path }) => ({ path, count: commits.get(path) ?? 0 }));
    printTable(
      "Files changed most often (commits)",
      largest(changed, ({ count }) => count).map(({ path, count }) => `${count} ${path}`),
    );
    printTable(
      "Largest files (lines of code)",
      largest(sizes, ({ lines }) => lines).map(({ path, lines }) => `${lines} ${path}`),
    );
    printTable(
      "Longest functions (lines of code, inner functions included)",
      largest(functions, ({ lines }) => lines).map((f) => `${f.lines} ${f.place} ${f.name}`),
    );
    printTable(
      `Branches, loops and try nested ${MIN_DEPTH} deep or more`,
      functions
        .filter(({ depth }) => depth >= MIN_DEPTH)
        .map((f) => `${f.depth} ${f.place} ${f.name}`),
    );
    printTable(
      `More than ${MAX_PARAMS} parameters`,
      functions
        .filter(({ params }) => params.length > MAX_PARAMS)
        .map((f) => `${f.params.length} ${f.place} ${f.name}`),
    );
    printTable(
      "Boolean parameters",
      functions.flatMap((f) =>
        f.params.filter(isBoolean).map((param) => `${f.place} ${f.name}(${nameOf(param)})`),
      ),
    );
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
