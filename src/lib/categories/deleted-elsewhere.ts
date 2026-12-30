// 見ていたカテゴリが、ほかの端末・タブで消されて、全てのメモに移るときに、移った先へ渡すもの。
// カテゴリの画面は、カテゴリが消えると書く欄ごと消えるため、書いている途中で選んでいた所と、移った訳を読み上げることを、
// ここに置いて渡す。利用者が自分で移った・消したときは使わない(押した所・隣の行が選ばれ、移った訳も分かっているため)。
// 書きかけは、ここでは渡さない(どの画面に出すかは、自分で消したときも含めて drafts.svelte.ts が決める)

// 書く欄の中で選んでいた所(移った先の書く欄で、続けて書けるように)。
// 入力欄なら、カーソルの位置か、選んでいた範囲とその向き(Shift+矢印で、続けて伸ばせるように)。
// "button" なら「画像を添付」を選ぶ(ボタンを選んでいたとき。入力欄を選ぶと、ボタンに押そうとしたキーが
// 書きかけに入り、スマホではキーボードも出るため)
export type FormFocus =
  | Pick<HTMLTextAreaElement, "selectionStart" | "selectionEnd" | "selectionDirection">
  | "button";

export const MOVED_MESSAGE = "カテゴリが削除されたため、全てのメモに移動しました。";

let formFocus: FormFocus | undefined;
let moved = false;

// 消されて移ることを伝える。書いている途中でなければ、focus は省く
export function leaveDeletedCategory(focus?: FormFocus): void {
  formFocus = focus;
  moved = true;
}

// 全てのメモの書く欄が、できたときに受け取る。受け取ったら空にする(次に開いたときに、また選ばないように)
export function takeFormFocus(): FormFocus | undefined {
  const taken = formFocus;
  formFocus = undefined;
  return taken;
}

// 上の列が、移った画面の名前の代わりに、移った訳を読むか。読んだら戻す
export function takeMoved(): boolean {
  const taken = moved;
  moved = false;
  return taken;
}
