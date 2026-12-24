// コードを、語とコメントに分ける。TypeScript・Svelte のマークアップ・CSS を、同じやり方で読む

interface Token {
  text: string;
  start: number;
  end: number;
  isComment: boolean;
}

const COMMENT = String.raw`\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\n]*`;
// 1行に収まる文字列、何行にもわたるテンプレート、語、そのほかの1文字
const WORDS =
  String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|` +
  "`(?:\\\\[\\s\\S]|[^`\\\\])*`" +
  String.raw`|[\p{L}\p{N}_$]+|\S`;
const PATTERN = new RegExp(`(?<comment>${COMMENT})|${WORDS}`, "gu");

const split = (source: string): Token[] =>
  [...source.matchAll(PATTERN)].map(({ 0: text, index, groups }) => ({
    text,
    start: index,
    end: index + text.length,
    isComment: groups?.comment !== undefined,
  }));

export const tokensOf = (source: string): Token[] =>
  split(source).filter(({ isComment }) => !isComment);

export const commentsOf = (source: string): Token[] =>
  split(source).filter(({ isComment }) => isComment);
