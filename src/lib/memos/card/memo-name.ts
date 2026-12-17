// 読み上げで、どのメモかを伝える名前(カードのボタンの名前に入れる。どのカードも同じ「削除」では、ボタンをたどっても見分けられないため)。
// 空でない最初の行を「」で囲む。長い行は MEMO_NAME_LENGTH 文字で切って「…」を付ける。本文が空なら「空のメモ」
export const MEMO_NAME_LENGTH = 20;

export function memoName(body: string): string {
  const line = body
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text !== "");
  if (line === undefined) return "空のメモ";
  // 絵文字等(2つの符号で1文字)を途中で切らないよう、文字ごとに数える
  const chars = [...line];
  const shown =
    chars.length > MEMO_NAME_LENGTH ? `${chars.slice(0, MEMO_NAME_LENGTH).join("")}…` : line;
  return `「${shown}」`;
}
