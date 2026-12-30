// 拡張子を付ける(監査の道具 .agents/skills/audit/scripts/app/app.ts が、このファイルを Node.js でもそのまま動かすため)
import { LOCALE } from "../../locale.ts";

export const MEMO_NAME_LENGTH = 20;
// 消す前の確かめでの長さ。初めが似たメモも見分けられるように長くする。幅 360px の画面で4行ほど
export const LONG_MEMO_NAME_LENGTH = 60;

// 見て1文字に見えるものを1文字と数える(絵文字の中には、国旗・家族等、いくつもの文字を組み合わせて1つに見えるものがあるため)。
// 本文の取り消し(edit-history.svelte.ts)と、画像のファイルの名前を縮めるとき(attachments.svelte.ts)にも使う
export const letters = new Intl.Segmenter(LOCALE, { granularity: "grapheme" });

// 文字の途中では切らない。長い行(本文は10万文字まで)を終わりまで数えないよう、超えたと分かった所でやめる
function shorten(line: string, maxLength: number): string {
  let count = 0;
  for (const { index } of letters.segment(line)) {
    if (count === maxLength) return `${line.slice(0, index)}…`;
    count++;
  }
  return line;
}

// どのメモかを伝える名前。カードのボタンの読み上げの名前(どのカードも同じ「削除」では、ボタンをたどっても見分けられないため)と、
// 画面にも出る文(ゴミ箱に入れた知らせ・ゴミ箱から戻した知らせ・画像を元に戻した知らせ・完全に削除する前の確かめ・画像を添付できなかった知らせ)に入れる。
// 空でない最初の行を「」で囲む。長い行は maxLength 文字で切って「…」を付ける。
// 本文が空なら「空のメモ」、画像があれば「画像だけのメモ」(空ではないため。shared/memo.ts の isEmptyMemo)。
// 引数の型に Memo を使わないのは、監査の道具(.agents/skills/audit/scripts/app/app.ts)も Node.js で読み込むため
// (Memo を読み込むと、拡張子なしの import が続く shared/memo.ts まで、Node.js の決まりで確かめられて通らない)
export function memoName(
  { body, images }: { body: string; images: readonly unknown[] },
  maxLength = MEMO_NAME_LENGTH,
): string {
  const line = body
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text !== "");
  if (line === undefined) return images.length > 0 ? "画像だけのメモ" : "空のメモ";
  return `「${shorten(line, maxLength)}」`;
}
