import {
  focusFirst,
  focusIfLost,
  nextOrPrevious,
  refocusRemovedRow,
  tryFocus,
} from "../lost-focus";

// カードが一覧から消えた後に、選ぶ場所。押したボタンがカードごと消えるため、選ぶ場所を決めて渡す。
// 全てのメモのカードを削除したら「元に戻す」を選ぶ(UndoTrash.svelte)。そこから Esc で離れたら、削除したカードの隣を選び、
// 押して戻したら、戻したカードを選ぶ(ゴミ箱の画面では、戻したカードが消えるため、すぐ隣を選ぶ)。
// ゴミ箱のカードを復元・完全に削除したら、すぐ隣を選ぶ(TrashCard.svelte)。
// 隣は、消す前に覚えておく(消えた後では、どこにあったか分からないため)。
// 隣がなければ(ゴミ箱の最後の1件)、空になったと伝える文言(EmptyMessage.svelte)を選ぶ
// (選択がページの頭に落ちると、キーボード・読み上げで使う人が、どこにいるか分からなくなるため)。
// メモの画面には、いつも書く欄があるため、隣がないのはゴミ箱だけ

// 消したカードの隣の入力欄。画面の中身(main)の入力欄(書く欄とカードの本文)のうち、次、なければ前のもの
let neighbor: HTMLElement | undefined;

export const emptyMessage = () => document.querySelector<HTMLElement>("[data-empty-message]");
// 画面の中身の最初の入力欄(書く欄。ゴミ箱は最初のカードの本文)、なければ空の文言
export const contentStart = () =>
  document.querySelector<HTMLElement>("main textarea") ?? emptyMessage();
const firstCardBody = () => document.querySelector<HTMLElement>("[data-memo-id] textarea");

// カード・書く欄の中の要素から、その本文の入力欄
export function cardBodyOf(element: Element): HTMLElement | null {
  return element.closest("article, form")?.querySelector<HTMLElement>("textarea") ?? null;
}

// 本文の入力欄の隣(画面の中身の入力欄のうち、次、なければ前で、残る(keep)もの)を探すもの。
// 並びは今のものを覚えておく(カードが消えた後に探すとき、どこにあったか分からなくなるため。拡大画面を閉じたとき)
export function neighborFinder(
  textarea: HTMLElement,
): (keep?: (other: HTMLElement) => boolean) => HTMLElement | undefined {
  const all = [...(textarea.closest("main")?.querySelectorAll<HTMLElement>("textarea") ?? [])];
  const i = all.indexOf(textarea);
  return (keep = () => true) => (i === -1 ? undefined : nextOrPrevious(all, i, keep));
}

// 消すカードの本文の入力欄を受け取り、隣を覚える
export function rememberNeighbor(textarea: HTMLElement): void {
  neighbor = neighborFinder(textarea)();
}

// 覚えておいた隣を選ぶ。隣がなければ、空の文言を選ぶ(消えた後に呼ぶ)。
// 隣がもう画面にないとき(ゴミ箱に入れた後に、ほかの画面へ移ってから戻した等)も、空の文言、なければ最初のカードの本文、
// なければ見出しを選ぶ
export function focusNeighbor(): void {
  focusFirst(neighbor, emptyMessage(), firstCardBody());
}

// 並べるメモ(list)が変わるたびに、書き換える前に呼ぶものを返す(MemoList・TrashList の $effect.pre)。
// 選んでいるカード(本文・ボタン・開いた確かめの画面)が、ほかの端末・タブで消されたら(ゴミ箱に入れた・戻した・完全に削除した・
// 30日で消えた・カテゴリが変わった)、押して消したときと同じく、隣のカード、なければ書く欄か空の文言を選ぶ。
// 空の文言を選んでいる間にメモが来て、文言が一覧に替わったら、最初のカードの本文を選ぶ。
// 初めて並べるとき(画面を移った)は、前の画面のカードが消えるだけのため、何もしない
export function followCards(list: () => readonly { id: string }[]): () => void {
  let first = true;
  return () => {
    const memos = list();
    if (first) {
      first = false;
      return;
    }
    if (memos.length > 0 && document.activeElement?.matches("[data-empty-message]")) {
      void focusIfLost(() => [firstCardBody()]);
      return;
    }
    const ids = new Set(memos.map((memo) => memo.id));
    // 行は、カードと確かめの画面を包む、一覧の項目
    const rows = [...document.querySelectorAll<HTMLElement>("li:has(> [data-memo-id])")];
    refocusRemovedRow(
      rows,
      (row) => ids.has(row.querySelector<HTMLElement>("[data-memo-id]")?.dataset.memoId ?? ""),
      (row) => row.querySelector("textarea"),
      contentStart,
    );
  };
}

function cardBody(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-memo-id="${CSS.escape(id)}"] textarea`);
}

// そのメモのカードが画面にあれば、隣を覚える
export function rememberCardNeighbor(id: string): void {
  const textarea = cardBody(id);
  if (textarea) rememberNeighbor(textarea);
}

// そのメモのカードの本文を選ぶ(戻したカード。画面に出た後に呼ぶ)。選べたかを返す(カードがあっても、止めた所の中なら選べない)
export function focusCard(id: string): boolean {
  return tryFocus(cardBody(id));
}
