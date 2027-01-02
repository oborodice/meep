// 2つ以上のファイルに書かれた、同じ文字と数を並べる。よいかどうかは決めない(スキル criteria の architecture の「Written twice」)
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { lineAt, readCode, type CodeFile } from "../../audit/scripts/code/code-files.ts";
import { isTest, readSource } from "../../working-rules/scripts/files.ts";
import { needParser } from "../../audit/scripts/code/parser.ts";
import {
  literal,
  readable,
  textOf,
  treeOf,
  visit,
  type Node,
} from "../../audit/scripts/code/tree.ts";

const USAGE = `usage: node <skills>/audit-architecture/scripts/literals.ts
Prints the texts and numbers that stand in the code of more than one file, with every place.
Leaves out tests, imports, types, markup, texts that are short or a single word such as "keydown",
numbers below 100 and the options of commands.`;

// 1語だけの文字(イベントや要素の名前が多い)と、コマンドに渡す指定(--json 等)
const COMMON_TEXT = /^([a-z]*|-.*)$/i;
// これより短い文字は、記号や区切りがほとんど
export const MIN_TEXT = 4;
export const MIN_NUMBER = 100;

interface Literal {
  value: string;
  line: number;
}

// 型に書いた文字は、合わなければ型の確かめで分かるため除く。これらは名前が TS で始まるが、型ではなく、中に式がある
const TYPED_VALUES = ["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression"];
const isType = ({ type }: Node) => type.startsWith("TS") && !TYPED_VALUES.includes(type);
const isPath = (parent: Node | undefined) =>
  /^(Import|ExportNamed|ExportAll)Declaration$/.test(parent?.type ?? "");

function valueOf(node: Node): string | undefined {
  const written = textOf(node);
  if (written !== undefined)
    return written.length >= MIN_TEXT && !COMMON_TEXT.test(written)
      ? JSON.stringify(written)
      : undefined;
  const number = Number(literal(node)?.replaceAll("_", ""));
  return number >= MIN_NUMBER ? String(number) : undefined;
}

// マークアップは見ない
const literalsOf = (file: CodeFile): Literal[] =>
  treeOf(file)
    .roots.filter(({ type }) => type === "Program")
    .flatMap((root) => [...visit(root)])
    .filter(({ parents }) => !isPath(parents.at(-1)) && !parents.some(isType))
    .flatMap(({ node }) => {
      const value = valueOf(node);
      return value === undefined ? [] : [{ value, line: lineAt(file.source, node.start) }];
    });

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    needParser();
    const code = readCode(shell, readFile).filter(({ path }) => !isTest(path));
    const all = readable(code).flatMap((file) =>
      literalsOf(file).map((found) => ({ path: file.path, ...found })),
    );
    const lines = [...Map.groupBy(all, ({ value }) => value)]
      .filter(([, uses]) => new Set(uses.map(({ path }) => path)).size > 1)
      .map(
        ([value, uses]) =>
          `${value}: ${uses.map(({ path, line }) => `${path}:${line}`).join(", ")}`,
      )
      .sort();
    for (const line of lines.length > 0 ? lines : ["(none)"]) console.log(line);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
