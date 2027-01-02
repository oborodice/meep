// 同じ形のコードが、1つのファイルの2か所か、2つのファイルに書いてある所を並べる。名前・文字列・数だけが違うものも、同じ形とみなす
import { readArgs, showUsage } from "../../../working-rules/scripts/args.ts";
import { printFailure } from "../../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import { isTest, lineAt, readCode, readSource, type CodeFile } from "./code-files.ts";
import { tokensOf } from "./tokens.ts";
import { needParser } from "./parser.ts";
import { children, readable, treeOf } from "./tree.ts";

const USAGE = `usage: node <skills>/audit/scripts/code/repeats.ts [--across]
Lists code that has the same shape in two places of one file, longest first: names, strings and
numbers may differ. With --across, the two places are in two files. Tests are left out.`;

// 同じ形が、これだけの語以上続いたら出す。
// これより少なくすると、数行だけのものが多く並ぶ。小さいものは、読んで見つける(audit-refactoring の C26)
export const MIN_TOKENS = 40;

interface Repeat {
  tokens: number;
  // 道のりと、行の初めと終わり
  first: string;
  second: string;
}

const KEYWORDS = new Set(
  "as async await break case catch class const continue default delete do else export extends false finally for function if in instanceof let new null of return satisfies static switch this throw true try type typeof undefined var void while".split(
    " ",
  ),
);

// 名前・文字列・数を、どれも同じものとみなす
function shapeOf(text: string): string {
  if (/^["'`]/.test(text)) return "s";
  if (/^[\p{L}\p{N}_$]/u.test(text)) return KEYWORDS.has(text) ? text : "x";
  return text;
}

interface Shaped {
  start: number;
  end: number;
  shape: string;
}

function shapesOf(file: CodeFile): Shaped[] {
  // import の並びは、どのファイルでも同じ形になるため除く
  const imports = treeOf(file)
    .roots.flatMap((root) => children(root, "body"))
    .filter(({ type }) => type === "ImportDeclaration");
  return tokensOf(file)
    .filter(({ start }) => !imports.some((node) => node.start <= start && start < node.end))
    .map(({ text, start, end }) => ({ start, end, shape: shapeOf(text) }));
}

interface Shapes extends CodeFile {
  shapes: Shaped[];
}

// file の中の、at 番目の語
interface Position {
  file: Shapes;
  at: number;
}

// 前に出た所(a)と後の所(b)から、同じ形が続く語の数。1つのファイルの中では、2つが重ならない所まで
function sameLength(a: Position, b: Position): number {
  const limit = a.file === b.file ? b.at - a.at : Infinity;
  let length = 0;
  while (
    length < limit &&
    a.at + length < a.file.shapes.length &&
    b.at + length < b.file.shapes.length &&
    a.file.shapes[a.at + length].shape === b.file.shapes[b.at + length].shape
  )
    length += 1;
  return length;
}

function shown({ file: { path, source, shapes }, at }: Position, length: number): string {
  const [first, last] = [shapes[at], shapes[at + length - 1]];
  return `${path}:${lineAt(source, first.start)}-${lineAt(source, last.end)}`;
}

// 後から出た所ごとに、前に出た所のうち、一番長く同じ形が続くものと組にする
function findRepeats(files: Shapes[], across: boolean): Repeat[] {
  // 初めの MIN_TOKENS 語の形ごとの、これまでに出た所
  const seen = new Map<string, Position[]>();
  const repeats: Repeat[] = [];
  for (const file of files) {
    // ここまでは、もう出した
    let reported = 0;
    for (let at = 0; at + MIN_TOKENS <= file.shapes.length; at += 1) {
      const window = file.shapes.slice(at, at + MIN_TOKENS);
      const key = window.map(({ shape }) => shape).join(" ");
      const earlier = seen.get(key) ?? [];
      const here = { file, at };
      seen.set(key, [...earlier, here]);
      if (at < reported) continue;
      const [longest] = earlier
        .filter((there) => (there.file !== file) === across)
        .map((there) => ({ there, tokens: sameLength(there, here) }))
        .filter(({ tokens }) => tokens >= MIN_TOKENS)
        .sort((a, b) => b.tokens - a.tokens);
      if (!longest) continue;
      const { there, tokens } = longest;
      repeats.push({ tokens, first: shown(there, tokens), second: shown(here, tokens) });
      reported = at + tokens;
    }
  }
  return repeats.sort((a, b) => b.tokens - a.tokens);
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const parsed = readArgs(
    { across: { type: "boolean" } },
    ({ positionals }) => positionals.length === 0,
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    needParser();
    const code = readCode(shell, readFile).filter(({ path }) => !isTest(path));
    const files = readable(code).map((file) => ({ ...file, shapes: shapesOf(file) }));
    const repeats = findRepeats(files, parsed.values.across === true);
    for (const { tokens, first, second } of repeats)
      console.log(`${tokens} tokens: ${first} and ${second}`);
    console.log(
      `${repeats.length} repeats of ${MIN_TOKENS} tokens or more in ${files.length} files`,
    );
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
