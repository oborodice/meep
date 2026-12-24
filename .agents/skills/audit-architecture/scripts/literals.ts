// 2つ以上のファイルに書かれた、同じ文字と数を並べる。よいかどうかは決めない(checklist.md の「Written twice」)
import ts from "typescript";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { codeFiles, isTest, readSource } from "../../audit/scripts/code-files.ts";
import { lineOf, parse } from "./source.ts";

const USAGE = `usage: node .claude/skills/audit-architecture/scripts/literals.ts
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

// 型に書いた文字は、合わなければ型の確かめで分かるため除く
function literalsOf(source: ts.SourceFile): Literal[] {
  const found: Literal[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    const isText = ts.isStringLiteralLike(node) && node.text.length >= MIN_TEXT;
    if (isText && !COMMON_TEXT.test(node.text))
      found.push({ value: JSON.stringify(node.text), line: lineOf(node) });
    if (ts.isNumericLiteral(node) && Number(node.text) >= MIN_NUMBER)
      found.push({ value: node.text, line: lineOf(node) });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const all = codeFiles(shell)
      .filter((path) => !isTest(path))
      .flatMap((path) =>
        literalsOf(parse(path, readFile(path))).map((literal) => ({ path, ...literal })),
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
