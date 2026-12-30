import { nextOrPrevious } from "../../focus/lost-focus";
import { bodyOrPicker, cardBodyOf } from "../../memos/card-list-focus";

// 画像の「×」をキーボードで押して外した後に選ぶ所。押したボタンは画像ごと消えるため、外す前に選んでおく
// (選択がページの頭に落ちると、カードでは選択が外れたことになり、ほかの「×」も隠れて、続けて外せなくなるため)。
// カードでは、その後に「元に戻す」を選び、ここは、そこから Esc で戻る所になる(memos/undo-offer/UndoRemoveImages.svelte)。
// 次の画像の「×」、なければ前の画像の「×」、外すと画像がなくなるなら、本文の入力欄(カードの本文・書く欄)。
// スマホでは、本文の代わりに「画像を添付」(入力欄を選ぶと、キーボードが出るため。card-list-focus.ts)。
// カードの削除で隣のカードを選ぶのと同じ決まり(memos/card-list-focus.ts)
export function focusAfterRemoval(button: HTMLElement): HTMLElement | undefined {
  const all = [
    ...(button.closest("ul")?.querySelectorAll<HTMLElement>("[data-image-remove]") ?? []),
  ];
  return (
    nextOrPrevious(all, all.indexOf(button), () => true) ??
    bodyOrPicker(cardBodyOf(button)) ??
    undefined
  );
}
