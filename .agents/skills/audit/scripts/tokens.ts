// コードを語に分け、語のある行を数える。コメントは入らない
import { lineAt, type CodeFile } from "./code-files.ts";
import { treeOf, visit } from "./tree.ts";

interface Token {
  text: string;
  start: number;
  end: number;
}

// 中を分けずに、1語とするもの: 文字列・正規表現・数・テンプレート
const WHOLE = new Set(["Literal", "TemplateLiteral", "TSTemplateLiteralType"]);

// 引用符や / がどこで閉じるかは、文字の並びだけでは決まらない。木にあるものは、その終わりまでを1語とする
export function tokensOf(file: CodeFile): Token[] {
  const { roots, comments } = treeOf(file);
  const nodes = roots.flatMap((root) => [...visit(root)].map(({ node }) => node));
  const wholes = nodes.filter(({ type }) => WHOLE.has(type));
  const ends = new Map([...wholes, ...comments].map(({ start, end }) => [start, end]));
  const commentStarts = new Set(comments.map(({ start }) => start));
  // マークアップの属性の値、語、そのほかの1文字
  const word = /"[^"\n]*"|[\p{L}\p{N}_$]+|\S/gu;
  const tokens: Token[] = [];
  for (let found = word.exec(file.source); found; found = word.exec(file.source)) {
    const start = found.index;
    const end = ends.get(start) ?? word.lastIndex;
    word.lastIndex = end;
    if (!commentStarts.has(start)) tokens.push({ text: file.source.slice(start, end), start, end });
  }
  return tokens;
}

// コメントと空の行を除いた、行の数。何行にもわたるテンプレートの文字列は、1語なので1行と数える
export const codeLines = (file: CodeFile): number =>
  new Set(tokensOf(file).map(({ start }) => lineAt(file.source, start))).size;
