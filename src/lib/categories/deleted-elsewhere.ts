import type { Attachments } from "../images/attach/attachments.svelte";

// 見ていたカテゴリが、ほかの端末・タブで消されて、全てのメモに移るときに、移った先へ渡すもの。
// カテゴリの画面は、カテゴリが消えると書く欄ごと消えるため、書きかけ(本文と、縮めている途中の画像も)と、
// 移った訳を読み上げることを、ここに置いて渡す。利用者が自分で移った・消したときは使わない(書きかけは、そのカテゴリのものとして消す)

// 書きかけ。focused: 書く欄を選んでいたか(移った先でも書く欄を選び、続けて書けるように)。
// "text" なら入力欄、"button" なら「画像を添付」を選ぶ(ボタンを選んでいたとき。入力欄を選ぶと、ボタンに押そうとしたキーが
// 書きかけに入り、スマホではキーボードも出るため)
export type Draft = {
  body: string;
  attachments: Attachments;
  focused: "text" | "button" | false;
};

export const MOVED_MESSAGE = "カテゴリが削除されたため、全てのメモに移動しました。";

let draft: Draft | undefined;
let moved = false;

// 消されて移ることを伝える。書きかけが空なら、draft は省く
export function leaveDeletedCategory(left?: Draft): void {
  // 前に渡したものを、誰も受け取らないまま次が来たら、前の画像を片付ける(受け取る書く欄は1つのため)
  draft?.attachments.dispose();
  draft = left;
  moved = true;
}

// 全てのメモの書く欄が、できたときに受け取る。受け取ったら空にする(次に開いたときに、また出さないように)
export function takeDraft(): Draft | undefined {
  const taken = draft;
  draft = undefined;
  return taken;
}

// 上の列が、移った画面の名前の代わりに、移った訳を読むか。読んだら戻す
export function takeMoved(): boolean {
  const taken = moved;
  moved = false;
  return taken;
}
