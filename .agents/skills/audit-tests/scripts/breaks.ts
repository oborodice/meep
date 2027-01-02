// ファイルの壊し方の候補を並べ、選んだものを、壊してテストを流す道具に渡せる一覧にする
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { codeFiles, lineAt } from "../../audit/scripts/code/code-files.ts";
import { readSource } from "../../working-rules/scripts/files.ts";
import { needParser } from "../../audit/scripts/code/parser.ts";
import { child, text, treeOf, visit, type Node } from "../../audit/scripts/code/tree.ts";
import { testsFor } from "./tests-of.ts";

const USAGE = `usage: node <skills>/audit-tests/scripts/breaks.ts <file>…
       node <skills>/audit-tests/scripts/breaks.ts <file>:<numbers>… [--tests <paths>]
Without numbers, lists ways to break each file: a condition that is always true or false, a part of
a condition left out, a limit moved by one, a statement or an attribute removed, an await dropped.
With them, such as <file>:3,7-9, prints those as a JSON list for the project's tool that tries breaks, or
to make by hand: in each "file", put "replace" in place of the one "search", and run the "tests". These are
the file's own tests, or without any, those that import it. --tests names others for all, separated by commas.`;
// 一覧で見せる、壊す所の長さ
const SHOWN_CHARS = 90;

// start から end までを text に置き換える
interface Edit {
  start: number;
  end: number;
  text: string;
}

const MOVED_LIMITS: Record<string, string> = { "<": "<=", "<=": "<", ">": ">=", ">=": ">" };
// 見た目だけのもの。確かめないと決めている(基準の tests の T37)
const LOOK_ONLY = ["class", "style"];

// 1つの節の壊し方
function editsOf(node: Node, source: string): Edit[] {
  const replace = ({ start, end }: Node, by: string): Edit => ({ start, end, text: by });
  const code = ({ start, end }: Node) => source.slice(start, end);
  const always = (test: Node) => [replace(test, "false"), replace(test, "true")];
  switch (node.type) {
    case "IfStatement":
    case "IfBlock":
    case "ConditionalExpression": {
      const test = child(node, "test");
      return test ? always(test) : [];
    }
    case "LogicalExpression": {
      const [left, right] = [child(node, "left"), child(node, "right")];
      // かっこを付け、外の式とのつながりを変えない
      return left && right
        ? [replace(node, `(${code(left)})`), replace(node, `(${code(right)})`)]
        : [];
    }
    case "BinaryExpression": {
      const [left, right] = [child(node, "left"), child(node, "right")];
      const moved = MOVED_LIMITS[text(node, "operator") ?? ""];
      return left && right && moved ? [replace(node, `${code(left)} ${moved} ${code(right)}`)] : [];
    }
    case "ExpressionStatement": {
      const expression = child(node, "expression");
      const awaited = expression?.type === "AwaitExpression" && child(expression, "argument");
      return [replace(node, ";"), ...(awaited ? [replace(node, `void ${code(awaited)};`)] : [])];
    }
    case "Attribute":
      return LOOK_ONLY.includes(text(node, "name") ?? "") ? [] : [replace(node, "")];
    default:
      return [];
  }
}

const editsIn = (path: string, source: string): Edit[] =>
  treeOf({ path, source })
    .roots.flatMap((root) => [...visit(root)])
    .flatMap(({ node }) => editsOf(node, source));

const oneLine = (code: string) => {
  const joined = code.replace(/\s+/g, " ");
  return joined.length > SHOWN_CHARS ? `${joined.slice(0, SHOWN_CHARS)}…` : joined;
};

const shown = (source: string, edit: Edit) =>
  `${lineAt(source, edit.start)}: ${oneLine(source.slice(edit.start, edit.end))} -> ${oneLine(edit.text) || "(removed)"}`;

// 道具は、探す文字が1か所だけにあることを求める。1か所になるまで、前後の行を足す
function uniqueSearch(source: string, edit: Edit): { search: string; replace: string } {
  let start = source.lastIndexOf("\n", edit.start) + 1;
  const lineEnd = (from: number) => {
    const at = source.indexOf("\n", from);
    return at === -1 ? source.length : at;
  };
  let end = lineEnd(edit.end);
  // 重なって続く所(同じ行が並ぶとき)は、数には出ないため、初めに見つかる所も見る
  const isUnique = (search: string) =>
    source.split(search).length === 2 && source.indexOf(search) === start;
  while (!isUnique(source.slice(start, end))) {
    start = source.lastIndexOf("\n", start - 2) + 1;
    end = lineEnd(Math.min(end + 1, source.length));
  }
  return {
    search: source.slice(start, end),
    replace: source.slice(start, edit.start) + edit.text + source.slice(edit.end, end),
  };
}

// "3,7-9" を番号の並びにする。file の候補にない番号なら投げる
function readNumbers(file: string, numbers: string, count: number): number[] {
  return numbers.split(",").flatMap((part) => {
    const [, first, last = first] = /^(\d+)(?:-(\d+))?$/.exec(part) ?? [];
    const [from, to] = [Number(first), Number(last)];
    if (!(from >= 1 && from <= to && to <= count))
      throw new Error(`${file}: "${part}" is not in 1-${count}`);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

interface Choice {
  file: string;
  // 一覧の番号。書いていなければ、選ばずに一覧を見る
  numbers?: string;
}

// "a.ts:3,7-9" を、ファイルと番号に分ける
function readChoice(arg: string): Choice {
  const colon = arg.indexOf(":");
  return colon === -1
    ? { file: arg }
    : { file: arg.slice(0, colon), numbers: arg.slice(colon + 1) };
}

function listEdits(file: string, source: string): void {
  console.log(file);
  editsIn(file, source).forEach((edit, i) => console.log(`${i + 1}. ${shown(source, edit)}`));
}

// 一覧を見るものと番号で選ぶものは混ぜられず、テストの名前は、選ぶときだけ渡せる
function fits(choices: Choice[], tests: string | undefined): boolean {
  const lists = choices.every(({ numbers }) => numbers === undefined);
  const chooses = choices.every(({ numbers }) => numbers !== undefined);
  return choices.length > 0 && (chooses || (lists && tests === undefined));
}

function testsImporting(file: string, shell: Shell, readFile: typeof readSource): string[] {
  const tests = testsFor(file, codeFiles(shell), readFile);
  if (tests.length === 0) throw new Error(`no test imports ${file}: name some with --tests`);
  return tests;
}

// 選んだ番号の壊し方を、一覧の形にする
function chosenBreaks(file: string, source: string, numbers: string) {
  const edits = editsIn(file, source);
  return readNumbers(file, numbers, edits.length).map((number) => ({
    file,
    ...uniqueSearch(source, edits[number - 1]),
  }));
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs(
    { tests: { type: "string" } },
    ({ values, positionals }) => fits(positionals.map(readChoice), values.tests),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { values, positionals } = read;
  try {
    needParser();
    const list = positionals.map(readChoice).flatMap(({ file, numbers }) => {
      const source = readFile(file);
      if (numbers === undefined) {
        listEdits(file, source);
        return [];
      }
      const tests = values.tests?.split(",") ?? testsImporting(file, shell, readFile);
      return chosenBreaks(file, source, numbers).map((chosen) => ({ ...chosen, tests }));
    });
    if (list.length > 0) console.log(JSON.stringify(list, null, 2));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
