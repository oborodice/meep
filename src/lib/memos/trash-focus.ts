// カードが一覧から消えた後に、選ぶ場所。押したボタンがカードごと消えるため、選ぶ場所を決めて渡す。
// 全てのメモのカードを削除したら「元に戻す」を選ぶ(UndoTrash.svelte)。そこから Esc で離れたら、削除したカードの隣を選び、
// 押して戻したら、戻したカードを選ぶ(ゴミ箱の画面で押したら、戻したカードは画面から消えるため、すぐ隣を選ぶ)。
// ゴミ箱のカードを復元・完全に削除したら、すぐ隣を選ぶ(TrashCard.svelte)。
// 隣は、消す前に覚えておく(消えた後では、どこにあったか分からないため)。
// 隣がなければ(ゴミ箱の最後の1件)、空になったと伝える文言(EmptyMessage.svelte)を選ぶ
// (選択がページの頭に落ちると、キーボード・読み上げで使う人が、どこにいるか分からなくなるため)。
// メモの画面には、いつも書く欄があるため、隣がないのはゴミ箱だけ

// 消したカードの隣の入力欄。画面の中身(main)の入力欄(書く欄とカードの本文)のうち、次、なければ前のもの
let neighbor: HTMLElement | undefined;
// 消したカードがあった画面の中身(隣がないときに、空の文言を探す所)
let page: HTMLElement | null = null;

// 消すカードの本文の入力欄を受け取り、隣を覚える
export function rememberNeighbor(textarea: HTMLElement): void {
  page = textarea.closest("main");
  const all = [...(page?.querySelectorAll<HTMLElement>("textarea") ?? [])];
  const i = all.indexOf(textarea);
  neighbor = i === -1 ? undefined : (all[i + 1] ?? all[i - 1]);
}

// 覚えておいた隣を選ぶ(もう画面にないときは、選べず、何も起きない)。隣がなければ、空の文言を選ぶ(消えた後に呼ぶ)
export function focusNeighbor(): void {
  if (neighbor) neighbor.focus();
  else page?.querySelector<HTMLElement>("[data-empty-message]")?.focus();
}

// そのメモのカードの本文の入力欄(画面になければ null)
function cardBody(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-memo-id="${CSS.escape(id)}"] textarea`);
}

// そのメモのカードが画面にあれば、隣を覚える(ゴミ箱の画面で「元に戻す」を押すと、戻したカードがゴミ箱から消えるため)
export function rememberCardNeighbor(id: string): void {
  const textarea = cardBody(id);
  if (textarea) rememberNeighbor(textarea);
}

// そのメモのカードの本文を選ぶ(戻したカード。画面に出た後に呼ぶ)。画面になければ選べず、false を返す
export function focusCard(id: string): boolean {
  const textarea = cardBody(id);
  textarea?.focus();
  return textarea !== null;
}
