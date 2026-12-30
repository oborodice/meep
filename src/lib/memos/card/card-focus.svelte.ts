import { afterPress } from "../../focus/after-press";

// カードを選んでいるか(カードの中に選択がある)と、カードから離れたとき。{@attach focus.attach} でカードに付ける。
// 選択がカードの中で移る(本文からカードの中のボタンへ等)間は、離れたとみなさない。
// カードを包む行(一覧の項目)へ移ったときも、行から外へ移るまでは、離れたとみなさない(ほかのタブでサインインして戻ったときに、アプリが行を選び(App.svelte)、
// 書き直そうと空にしたメモが消えるため)。行だけを選んでも、カードを選んだことにはしない(追加したカード等)。
// 「完了」も行を選ぶが、書き終えたときのため、leave で離れたことにする。
// ページそのものから離れたとき(画像のファイルを選ぶ画面・ほかのアプリ)も、戻ってくるため離れたとみなさない。
// 重ねて出す画面(モーダルの dialog。カードの画像を大きく見る画面等)へ移ったときも、閉じると戻ってくるため、離れたとみなさない
// (離れたとみなすと、選んでいる間だけ並べる画像のボタンが消え、閉じたときに戻る先がなくなるため)。
// カードの画像を外して出た「元に戻す」へ移ったときも、戻ってくるため、同じ(UndoRemoveImages.svelte。空になったカードが、戻す前に消えないように)。
// 削除したほかのメモの「元に戻す」へ移ったときも、押し終えるまでは同じ(UndoTrash.svelte。空になったカードが先に消えると、
// その知らせに替わり、押そうとしたボタンがなくなるため)。押せば、戻したカードを選ぶため、離れたとみなす。
// アプリがカードを止めて(inert。画面が古くなった・サインインが要るようになった等)、選択をほかへ移したときも、利用者が離れたのではないため、
// 離れたとみなさない(書き直そうと空にしたメモが、打つ前に消え、取り消しの履歴もなくなるため)。
// 選択がカードに戻らないまま、止めるのが終わった・dialog が閉じた後は、行の外が選ばれたときに、離れたとみなす。
// 選んだままタブを閉じたときは、離れたことが知らされないため、閉じるときにも離れたとして知らせる(選んだままにはする)。
// ただし、アプリがカードを止めている間に閉じたときは、知らせない(更新するための読み込み直しと、見分けられないため)。
// 離れたときの処理は、選択が外れた知らせが済んでから行う(すぐには行わない)。ほかの所を押して離れたなら、押し終えてから行う(after-press.ts)
export class CardFocus {
  #selected = $state(false);
  #onleave: () => void;

  // onleave: カードから離れたとき(空のメモを片付ける等)
  constructor(onleave: () => void) {
    this.#onleave = onleave;
  }

  get selected(): boolean {
    return this.#selected;
  }

  // 選択の移り先によらず、離れたことにする(「完了」を押した)
  leave(): void {
    if (!this.#selected) return;
    this.#selected = false;
    this.#onleave();
  }

  attach = (card: HTMLElement) => {
    const row = card.closest("li") ?? card;
    // 選択が外れた知らせが済んでから確かめる。選んだままのカードを Svelte が片付ける(ゴミ箱に入れた等)ときも、片付ける最中に選択が外れたと知らされ、
    // その最中は状態を変えられない(state_unsafe_mutation)ため。
    // カードが消えていれば、片付けるものもないため何もしない。選択がカードか行にあれば、離れていない
    const leaveIfLeft = () => {
      if (!card.isConnected || row.contains(document.activeElement)) return;
      if (inModal(document.activeElement) || card.closest("[inert]")) return;
      if (isUndoOf(card, document.activeElement)) return;
      this.leave();
    };
    const checkLeft = () => queueMicrotask(() => afterPress(leaveIfLeft));
    const onfocusin = (e: FocusEvent) => {
      if (e.target instanceof Node && card.contains(e.target)) this.#selected = true;
      else checkLeft();
    };
    const onfocusout = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && row.contains(e.relatedTarget)) return;
      if (document.hasFocus()) checkLeft();
    };
    // 「元に戻す」から、どこも選ばずに離れた(何もない所を押した等)。ほかの所を選べば focusin で分かるが、これでは来ない。
    // 押して消えたときは、戻した画像を選び直すため、離れたとみなさない
    const onundoblur = (e: FocusEvent) => {
      const undo = e.target as Element;
      if (e.relatedTarget !== null || !isUndoOf(card, undo) || !document.hasFocus()) return;
      queueMicrotask(() => {
        if (undo.isConnected) checkLeft();
      });
    };
    const onpagehide = () => {
      const active = document.activeElement;
      if (this.#selected && (row.contains(active) || isUndoOf(card, active))) this.#onleave();
    };
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener("focusin", onfocusin, { signal });
    document.addEventListener("focusout", onundoblur, { signal });
    row.addEventListener("focusout", onfocusout, { signal });
    window.addEventListener("pagehide", onpagehide, { signal });
    return () => controller.abort();
  };
}

// カードの画像を外して出たか、メモを削除して出た「元に戻す」か
function isUndoOf(card: HTMLElement, element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  const { undoRemoved, undoTrash } = element.dataset;
  return undoTrash !== undefined || (undoRemoved ?? null) === card.dataset.memoId;
}

// 重ねて出す画面(モーダルの dialog)の中か
function inModal(element: EventTarget | null): boolean {
  return element instanceof Element && element.closest("dialog:modal") !== null;
}
