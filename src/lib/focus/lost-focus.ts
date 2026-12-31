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

// 空の文言(EmptyMessage.svelte。メモ・ゴミ箱が空のとき)
export const emptyMessage = () => document.querySelector<HTMLElement>("[data-empty-message]");
// 画面の中身の最初の入力欄(書く欄。ゴミ箱は最初のカードの本文)、なければ空の文言。
// 入力欄を選ばないとき(text-field.ts)は、入力欄の代わりに、最初の行(カードの行。IncrementalList.svelte)
export const contentStart = () =>
  document.querySelector<HTMLElement>(
    mayFocusTextField() ? "main textarea" : 'main li[tabindex="-1"]',
  ) ?? emptyMessage();

// 候補を順に選び、選べた所で止める。どれも選べなければ、ページの見出し(tabindex="-1"。PageTitle.svelte)。
// 見出しは、いつも見えている上の列にある。それでもブラウザは一覧を動かすため、preventScroll で止める
export function focusFirst(...candidates: (HTMLElement | null | undefined)[]): void {
  if (!candidates.some(tryFocus))
    document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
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

// 画面の中身(main)がこれから替わるときに、消える前に呼ぶ。中身を選んでいて、一緒に消えたら、見出しを選ぶ。
// 中身の外(サイドバー等)を選んでいたときは、そちらに任せる
export function focusHeadingIfContentLost(): void {
  if (document.querySelector("main")?.contains(document.activeElement)) void focusIfLost();
}

// 選んでいる所を含む行が、消える(keep でない)なら、消えた後に、残る隣の行(次、なければ前)か、その中の所(pick)を選ぶ。
// 隣がなければ、fallback(書き換えた後に探す)。書き換える前に呼ぶ($effect.pre)。選んでいる所が行の中になければ、何もしない
export function refocusRemovedRow(
  rows: readonly HTMLElement[],
  keep: (row: HTMLElement) => boolean,
  pick: (row: HTMLElement) => HTMLElement | null | undefined,
  fallback: () => HTMLElement | null | undefined = () => null,
): void {
  const chosen = rows.find((row) => row.contains(document.activeElement));
  if (!chosen || keep(chosen)) return;
  const next = nextOrPrevious(rows, rows.indexOf(chosen), keep);
  void focusIfLost(() => [next && pick(next), fallback()]);
}
