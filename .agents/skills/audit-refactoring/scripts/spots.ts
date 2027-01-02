// 1つずつ読んで決める所を並べる: 型の確かめを外した所、道具の知らせを止めた所、名前のない数、何度も書いた文字列、
// true・false だけの引数、書き終えていない印
import { STATUS_CODES } from "node:http";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { lineAt, readCode, type CodeFile } from "../../audit/scripts/code/code-files.ts";
import { isTest, readSource } from "../../working-rules/scripts/files.ts";
import { printList } from "../../audit/scripts/print-list.ts";
import { needParser } from "../../audit/scripts/code/parser.ts";
import {
  child,
  children,
  isFunction,
  literal,
  readable,
  text,
  treeOf,
  visit,
  type Node,
  type Visit,
} from "../../audit/scripts/code/tree.ts";

const USAGE = `usage: node <skills>/audit-refactoring/scripts/spots.ts
Prints the places to read one by one: type checks and lint rules turned off, numbers without a name,
strings written several times in a file, true or false given as an argument, and notes of
unfinished work. Tests are left out.`;

// 読めば分かり、名前を付けない数: 小さい数と、HTTP のステータス
const PLAIN_NUMBERS = new Set(["0", "1", "2", ...Object.keys(STATUS_CODES)]);
// 同じ文字列を、1つのファイルのこれだけの所に書いていたら出す
const MIN_STRINGS = 3;
// 出すコードの長さ。これより長ければ、終わりを「…」にして、この長さに収める
export const MAX_SHOWN = 80;

// 文字を含む文字列。記号・空白だけのものは、読めば分かる
const IS_WORD = /^["'].*\p{L}/u;

const TURNED_OFF =
  /svelte-ignore[^\n]*|@ts-(?:ignore|expect-error|nocheck)|(?:ox|es)lint-disable[^\n]*/;
const UNFINISHED = /\b(?:TODO|FIXME|HACK|XXX)\b[^\n]*/;

interface Read extends CodeFile {
  visits: Visit[];
  comments: Node[];
}

const readTrees = (shell: Shell, readFile: typeof readSource): Read[] =>
  readable(readCode(shell, readFile).filter(({ path }) => !isTest(path))).map((file) => {
    const { roots, comments } = treeOf(file);
    return { ...file, visits: roots.flatMap((root) => [...visit(root)]), comments };
  });

const shown = ({ path, source }: CodeFile, { start, end }: Node) => {
  const code = source.slice(start, end).replace(/\s+/g, " ");
  return `${path}:${lineAt(source, start)} ${code.length > MAX_SHOWN ? `${code.slice(0, MAX_SHOWN - 1)}…` : code}`;
};

// 型を言い切る所(as const のほか)・! ・any
function isTypeEscape({ node }: Visit): boolean {
  if (node.type !== "TSAsExpression")
    return node.type === "TSNonNullExpression" || node.type === "TSAnyKeyword";
  const type = child(node, "typeAnnotation");
  return text(child(type, "typeName"), "name") !== "const";
}

const isNumber = (node: Node) => /^\d/.test(literal(node) ?? "");

// 名前を付けた数か: 一番外側の const の値と、オブジェクトの名前付きの値
function isNamed(parents: Node[]): boolean {
  const inFunction = parents.some(isFunction);
  return (
    parents.at(-1)?.type === "Property" ||
    (!inFunction && parents.some(({ type }) => type === "VariableDeclarator"))
  );
}

const isUnnamedNumber = ({ node, parents }: Visit) =>
  isNumber(node) && !PLAIN_NUMBERS.has(literal(node) ?? "") && !isNamed(parents);

// 型に書いてある文字列は、書き間違えると型の確かめで分かるため除く
function typedStrings(files: Read[]): Set<string> {
  const literals = files.flatMap(({ visits }) =>
    visits.filter(({ node }) => node.type === "TSLiteralType"),
  );
  return new Set(literals.flatMap(({ node }) => literal(child(node, "literal")) ?? []));
}

function repeatedStrings(file: Read, typed: ReadonlySet<string>): string[] {
  const lines = new Map<string, number[]>();
  for (const { node, parents } of file.visits) {
    const quoted = literal(node);
    if (!quoted || !IS_WORD.test(quoted) || typed.has(quoted)) continue;
    if (/^(Import|Export)/.test(parents.at(-1)?.type ?? "")) continue;
    lines.set(quoted, [...(lines.get(quoted) ?? []), lineAt(file.source, node.start)]);
  }
  return [...lines]
    .filter(([, at]) => at.length >= MIN_STRINGS)
    .map(([quoted, at]) => `${file.path}:${at.join(",")} ${quoted}`);
}

// コメントのうち、wanted に合うもの
const commentsWith = ({ path, source, comments }: Read, wanted: RegExp) =>
  comments.flatMap(({ start, end }) => {
    const found = wanted.exec(source.slice(start, end));
    return found ? `${path}:${lineAt(source, start + found.index)} ${found[0]}` : [];
  });

// Svelte の $state(true) 等は、呼び出しに見えるが、初めの値
function isBooleanArgument({ node, parents }: Visit): boolean {
  const call = parents.at(-1);
  const isCall = call?.type === "CallExpression" || call?.type === "NewExpression";
  return (
    isCall &&
    /^(true|false)$/.test(literal(node) ?? "") &&
    !text(child(call, "callee"), "name")?.startsWith("$") &&
    children(call, "arguments").includes(node)
  );
}

// true・false をいくつ渡していても、呼び出しは1度だけ出す
function callsWithBoolean(file: Read): string[] {
  const calls = file.visits.filter(isBooleanArgument).flatMap(({ parents }) => parents.slice(-1));
  return [...new Set(calls)].map((call) => shown(file, call));
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    needParser();
    const files = readTrees(shell, readFile);
    const nodes = (wanted: (found: Visit) => boolean) =>
      files.flatMap((file) => file.visits.filter(wanted).map(({ node }) => shown(file, node)));
    printList("Types asserted or any", nodes(isTypeEscape));
    printList(
      "Checks turned off",
      files.flatMap((file) => commentsWith(file, TURNED_OFF)),
    );
    printList("Numbers without a name", nodes(isUnnamedNumber));
    const typed = typedStrings(files);
    printList(
      `Strings written ${MIN_STRINGS} times or more in a file`,
      files.flatMap((file) => repeatedStrings(file, typed)),
    );
    printList("true or false as an argument", files.flatMap(callsWithBoolean));
    printList(
      "Notes of unfinished work",
      files.flatMap((file) => commentsWith(file, UNFINISHED)),
    );
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
