// カードを選んでいるか(カードの中に選択がある)と、カードから離れたとき。{@attach focus.attach} でカードに付ける。
// 選択がカードの中で移る(本文からカードの中のボタンへ等)間は、離れたとみなさない。
// ページそのものから離れたとき(画像のファイルを選ぶ画面・ほかのアプリ)も、戻ってくるため離れたとみなさない。
// 選んだままタブを閉じたときは、離れたことが知らされないため、閉じるときにも離れたとして知らせる(選んだままにはする)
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

  attach = (card: HTMLElement) => {
    const onfocusin = () => {
      this.#selected = true;
    };
    const onfocusout = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && card.contains(e.relatedTarget)) return;
      if (!document.hasFocus()) return;
      this.#selected = false;
      this.#onleave();
    };
    const onpagehide = () => {
      if (card.contains(document.activeElement)) this.#onleave();
    };
    card.addEventListener("focusin", onfocusin);
    card.addEventListener("focusout", onfocusout);
    window.addEventListener("pagehide", onpagehide);
    return () => {
      card.removeEventListener("focusin", onfocusin);
      card.removeEventListener("focusout", onfocusout);
      window.removeEventListener("pagehide", onpagehide);
    };
  };
}
