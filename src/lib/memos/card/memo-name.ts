import { LOCALE } from "#shared/locale";

export const MEMO_NAME_LENGTH = 20;

// 見て1文字に見えるものを1文字と数える(絵文字の中には、国旗・家族等、いくつもの文字を組み合わせて1つに見えるものがあるため)
const letters = new Intl.Segmenter(LOCALE, { granularity: "grapheme" });

// 文字の途中では切らない。長い行(本文は10万文字まで)を終わりまで数えないよう、超えたと分かった所でやめる
function shorten(line: string, maxLength: number): string {
  let count = 0;
  for (const { index } of letters.segment(line)) {
    if (count === maxLength) return `${line.slice(0, index)}…`;
    count++;
  }
  return line;
}

// 読み上げで、どのメモかを伝える名前(カードのボタンの名前に入れる。どのカードも同じ「削除」では、ボタンをたどっても見分けられないため)。
// 空でない最初の行を「」で囲む。長い行は MEMO_NAME_LENGTH 文字で切って「…」を付ける。
// 本文が空なら「空のメモ」
export function memoName(body: string): string {
  const line = body
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text !== "");
  if (line === undefined) return "空のメモ";
  return `「${shorten(line, MEMO_NAME_LENGTH)}」`;
}
