// 一覧(list)の行のうち、画面に見えているもの・使っているものを探す(IncrementalList.svelte が、見ている所を覚え、動かさないために使う)
import { reservedTop } from "../focus/scroll-padding";

// 上の列の裏から出ている、一番上の行
export function topRow(list: Element): Element | undefined {
  const hidden = reservedTop();
  return [...list.children].find((row) => row.getBoundingClientRect().bottom > hidden);
}

// 一覧の上の端まで見えているか
export function topInView(list: Element): boolean {
  return list.getBoundingClientRect().top > reservedTop();
}

function inView(element: Element): boolean {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > reservedTop() && top < innerHeight;
}

// 今使っている行: 選んでいる所のある行。なければ、見ている一番上の行。どちらも、画面に出ているものだけ。
// 書きかけのある書く欄(data-half-written。MemoForm.svelte)の中を選んでいれば、なし(行を止めると、書く欄が動くため)。
// ページの頭にいるときも、行の中を選んでいなければ、なし(止めると、開いてすぐ届いたメモの分だけページが下がり、書く欄も新しいメモも見えなくなるため)。
// 行そのものを選んでいるときも同じ。スマホで追加した後等に、アプリが選んだだけで、見た目では分からない(card-list-focus.ts の focusCardRow)
export function rowInUse(list: Element): Element | undefined {
  const active = document.activeElement;
  const focused = [...list.children].find((row) => row.contains(active));
  const inside = focused && focused !== active;
  const mayHold = inside || scrollY > 0;
  if (focused && mayHold && inView(focused)) return focused;
  const writing = active?.closest("[data-half-written]");
  return (writing && inView(writing)) || !mayHold ? undefined : topRow(list);
}
