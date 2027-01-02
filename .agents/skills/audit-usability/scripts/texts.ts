// アプリが画面に出し、読み上げに渡す文を、書いてある所と並べて全て出す。よいかどうかは決めない(criteria のスキルの usability.md の「Words」)
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { codeFiles, lineAt, type CodeFile } from "../../audit/scripts/code/code-files.ts";
import { isTest, readSource } from "../../working-rules/scripts/files.ts";
import { printList } from "../../audit/scripts/print-list.ts";
import { needParser } from "../../audit/scripts/code/parser.ts";
import { text, treeOf, visit, writtenParts, type Node } from "../../audit/scripts/code/tree.ts";

const USAGE = `usage: node <skills>/audit-usability/scripts/texts.ts <path>...
Prints every Japanese text in the code at the paths, such as the folders of the app, file by
file: what it shows, and what it hands to screen readers. {…} stands for a value put into the text.`;

// 日本語の文字。コードの中では、画面に出る文言か、コメントにある
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

function textOf(node: Node): string | undefined {
  if (node.type === "Literal") return text(node, "value");
  if (node.type === "TemplateLiteral") return writtenParts(node).join("{…}");
  return node.type === "Text" ? text(node, "data") : undefined;
}

// 画面に出るものは、どれも日本語の文字を含む(記号・英語だけのものは、マークアップにしかない)
function textsOf(file: CodeFile): string[] {
  return treeOf(file)
    .roots.flatMap((root) => [...visit(root)])
    .flatMap(({ node }) => {
      const found = textOf(node)?.replace(/\s+/g, " ").trim();
      if (found === undefined || !JAPANESE.test(found)) return [];
      return [{ line: lineAt(file.source, node.start), found }];
    })
    .map(({ line, found }) => `${line}: ${found}`);
}

const isUnder = (path: string, folders: string[]): boolean =>
  folders.some((folder) => path === folder || path.startsWith(`${folder.replace(/\/$/, "")}/`));

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs({}, ({ positionals }) => positionals.length > 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  const paths = read.positionals;
  try {
    needParser();
    const files = codeFiles(shell).filter((path) => !isTest(path) && isUnder(path, paths));
    if (files.length === 0) throw new Error(`No code at ${paths.join(", ")}.`);
    for (const path of files) {
      const texts = textsOf({ path, source: readFile(path) });
      if (texts.length > 0) printList(path, texts);
    }
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
