import { tick } from "svelte";
import { mayFocusTextField } from "./text-field";

// 選んでいた所が消えるとき(ほかの端末・タブで消された等)に、代わりに選ぶ所。
// 選択がページの頭に落ちると、キーボード・読み上げで使う人が、どこにいるか分からなくなるため。
// 隣は消える前に決めておき(消えた後では、どこにあったか分からないため)、選ぶのは消えた後にする

// 並び(items)の i 番目の次、なければ前のうち、残る(keep)もの
export function nextOrPrevious<T>(
  items: readonly T[],
  i: number,
  keep: (item: T) => boolean,
): T | undefined {
  return items.slice(i + 1).find(keep) ?? items.slice(0, Math.max(i, 0)).findLast(keep);
}

// 空の文言(EmptyMessage.svelte。メモ・ゴミ箱が空のとき。まだ受け取り終えていないときも)
export const emptyMessage = () => document.querySelector<HTMLElement>("[data-empty-message]");
// 画面の中身の最初の入力欄(書く欄。ゴミ箱は最初のカードの本文)、なければ空の文言。
// 入力欄を選ばないとき(toText でない。text-field.ts)は、入力欄の代わりに、最初の行(カードの行。IncrementalList.svelte)
export const contentStart = (toText = mayFocusTextField()) =>
  document.querySelector<HTMLElement>(toText ? "main textarea" : 'main li[tabindex="-1"]') ??
  emptyMessage();

// 候補を順に選び、選べた所で止める。どれも選べなければ、ページの見出し(tabindex="-1"。PageTitle.svelte)
export function focusFirst(...candidates: (HTMLElement | null | undefined)[]): void {
  [...candidates, document.querySelector<HTMLElement>("h1")].some(tryFocus);
}

// 選び、選べたかを返す。画面にあるかでは決めない(止めた所(inert)・隠した所の中は、focus() を呼んでも何も起きないため)
export function tryFocus(element: HTMLElement | null | undefined): boolean {
  element?.focus();
  return !!element && document.activeElement === element;
}

// 画面を書き換えた後に、選択がページに落ちていたら、候補(find。書き換えで出るものもあるため、書き換えた後に探す)から選ぶ。
// 落ちていなければ(ほかが選び直した)、そのままにする
export async function focusIfLost(
  find: () => (HTMLElement | null | undefined)[] = () => [],
): Promise<void> {
  await tick();
  const active = document.activeElement;
  if (active === null || active === document.body) focusFirst(...find());
}

// 選んでいる所を含む行が、消える(keep でない)なら、消えた後に、残る隣の行(次、なければ前)の中の所(pick)を選ぶ。
// 隣がなければ、fallback(書き換えた後に探す)。書き換える前に呼ぶ($effect.pre)。選んでいる所が行の中になければ、何もしない
export function refocusRemovedRow(
  rows: readonly HTMLElement[],
  keep: (row: HTMLElement) => boolean,
  pick: (row: HTMLElement) => HTMLElement | null,
  fallback: () => HTMLElement | null | undefined = () => null,
): void {
  const i = rows.findIndex((row) => row.contains(document.activeElement));
  if (i === -1 || keep(rows[i])) return;
  const next = nextOrPrevious(rows, i, keep);
  void focusIfLost(() => [next && pick(next), fallback()]);
}
