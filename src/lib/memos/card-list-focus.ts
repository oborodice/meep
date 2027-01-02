import {
  emptyMessage,
  focusFirst,
  focusIfLost,
  nextOrPrevious,
  refocusRemovedRow,
  tryFocus,
} from "../focus/lost-focus";
import { mayFocusTextField } from "../focus/text-field";

// カードが一覧から消えた後に、選ぶ場所。押したボタンがカードごと消えるため、選ぶ場所を決めて渡す。
// 全てのメモのカードを削除したら「元に戻す」を選ぶ(UndoTrash.svelte。画像を外して空になったカードから離れたときは、離れた先のまま)。そこから Esc で離れたら、削除したカードの隣を選び、
// 押して戻したら、戻したカードを選ぶ(ゴミ箱の画面では、戻したカードが消えるため、すぐ隣を選ぶ)。
// ゴミ箱のカードを復元・完全に削除したら、すぐ隣を選ぶ(押したボタンごとカードが消えたのを見て選ぶ。followCards)。
// ほかの端末・タブで消されたら、書ける欄を避けて隣を選ぶ(打ち続けたキーが入るため。これも followCards。
// 画像を大きく見ている間に消されたら、閉じたときに同じく選ぶ。ImageViewer.svelte)。
// 隣は、消す前に覚えておく(消えた後では、どこにあったか分からないため)。
// 隣がなければ、空になったと伝える文言(EmptyMessage.svelte)を選ぶ
// (選択がページの頭に落ちると、キーボード・読み上げで使う人が、どこにいるか分からなくなるため)。
// ここで削除したときの隣は、書く欄も数えるため、隣がないのはゴミ箱だけ。
// 本文を選ぶ所は、スマホで入力欄を選んでいなかったなら、本文の代わりに、そのカードの行を選ぶ(キーボードが出るため。text-field.ts)。
// カード・書く欄が残るときは、行ではなく、その中の「画像を添付」を選ぶ(bodyOrPicker)

// 消したカードの隣の入力欄。画面の中身(main)の入力欄(書く欄とカードの本文)のうち、次、なければ前のもの。
// WeakRef にするのは、ほかの画面へ移った後に、離れた一覧を丸ごとメモリに残さないように(入力欄を持つと、それを囲む一覧も残る)。
// 画面にある間は、ページが入力欄を持つため、消えない
let neighbor: WeakRef<HTMLElement> | undefined;

// カード(ID を渡すと、そのメモのカード)と、それを包む行(カードと確かめの画面を包む、一覧の項目)
const cardSelector = (id?: string) =>
  id === undefined ? "[data-memo-id]" : `[data-memo-id="${CSS.escape(id)}"]`;
const rowSelector = (id?: string) => `li:has(> ${cardSelector(id)})`;

const firstCardBody = () => document.querySelector<HTMLElement>(`${cardSelector()} textarea`);

// カード・書く欄の中の要素から、その本文の入力欄
export function cardBodyOf(element: Element): HTMLElement | null {
  return element.closest("article, form")?.querySelector<HTMLElement>("textarea") ?? null;
}

// 本文の入力欄を選ぶ代わりに選ぶ所。入力欄を選んでよければ(toText)本文、よくなければ、そのカードの行(書く欄には行がなく、ない)
export function bodyOrRow(
  body: HTMLElement | null | undefined,
  toText = mayFocusTextField(),
): HTMLElement | null | undefined {
  return toText ? body : body?.closest<HTMLElement>(rowSelector());
}

// カード・書く欄は残り、その中の選んでいた所(画像の「×」・「折りたたむ」等)だけが消える・押せなくなるときに、選ぶ所。
// 入力欄を選んでよければ本文、よくなければ、同じカード・書く欄の「画像を添付」。カードの行を選ぶと、
// 続けて画像を外す・差し替えるのに、キーボードでは本文から選び直すことになるため。「画像を添付」のないカード(ゴミ箱)は行
// ボタンを選んでいて、ほかの端末・タブの変更で消えるときは、本文を選ばない(toText に false。押そうとしたキーが、本文に入るため)。
export function bodyOrPicker(
  body: HTMLElement | null | undefined,
  toText = mayFocusTextField(),
): HTMLElement | null | undefined {
  const picker = body?.closest("article, form")?.querySelector<HTMLElement>("[data-image-pick]");
  return (!toText && picker) || bodyOrRow(body, toText);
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
  const found = neighborFinder(textarea)();
  neighbor = found && new WeakRef(found);
}

const neighborPlaces = (toText: boolean) => [
  bodyOrRow(neighbor?.deref(), toText),
  emptyMessage(),
  // 隣がもう画面にないときのカードは、選んだ覚えのないもののため、本文は選ばない(次に押したキーで、書き換えないように)
  bodyOrRow(firstCardBody(), false),
];

// 覚えておいた隣を選ぶ。隣がなければ、空の文言を選ぶ(消えた後に呼ぶ)。
// 隣がもう画面にないとき(ゴミ箱に入れた後に、ほかの画面へ移ってから戻した等)も、空の文言、なければ最初のカードの行、
// なければ見出しを選ぶ
export function focusNeighbor(): void {
  focusFirst(...neighborPlaces(mayFocusTextField()));
}

// 「元に戻す」が、押さずに消えるとき(ほかの端末・タブで戻された・消された)に、覚えておいた隣の行を選ぶ(消える前に呼ぶ)。
// 端末によらず入力欄を選ばないのは、「元に戻す」に押そうとしたキーで、隣のメモを書き換えないように。
// 一覧も同時に変わるため、書き換えた後に選ぶ
export function focusNeighborRowIfLost(): void {
  void focusIfLost(() => neighborPlaces(false));
}

// 並べるメモ(list)が変わるたびに、書き換える前に呼ぶものを返す(MemoList・TrashList の $effect.pre)。
// 選んでいるカード(本文・ボタン・開いた確かめの画面・行そのもの)が、ほかの端末・タブで消されたら(ゴミ箱に入れた・戻した・完全に削除した・
// 30日で消えた・カテゴリが変わった)、隣のカード、なければ空の文言を選ぶ。ゴミ箱のカードを、ここで復元・完全に削除したときも同じ。
// 空の文言を選んでいる間にメモが来て、文言が一覧に替わったら、最初のカードを選ぶ。
// カードは、書ける本文ではなく行を選ぶ(書く欄も選ばない)。消えたことに気付かずに打ち続けたキーで、関係のないメモを書き換えないように。
// ゴミ箱の本文は読むだけのため、入力欄を選んでよければ(行を選んでいたとき・スマホで入力欄でない所を選んでいたときは、よくない)本文を選ぶ。
// 初めて並べるとき(画面を移った)は、前の画面のカードが消えるだけのため、何もしない
export function followCards(list: () => readonly { id: string }[]): () => void {
  let first = true;
  return () => {
    const memos = list();
    if (first) {
      first = false;
      return;
    }
    const active = document.activeElement;
    const toText = !active?.matches(rowSelector()) && mayFocusTextField();
    const readOnlyBodyOrRow = (row: HTMLElement | null) =>
      (toText && row?.querySelector<HTMLElement>("textarea[readonly]")) || row;
    const firstCard = () => readOnlyBodyOrRow(document.querySelector<HTMLElement>(rowSelector()));
    if (memos.length > 0 && active?.matches("[data-empty-message]")) {
      void focusIfLost(() => [firstCard()]);
      return;
    }
    const ids = new Set(memos.map((memo) => memo.id));
    refocusRemovedRow(
      [...document.querySelectorAll<HTMLElement>(rowSelector())],
      (row) => ids.has(row.querySelector<HTMLElement>(cardSelector())?.dataset.memoId ?? ""),
      readOnlyBodyOrRow,
      // 隣がなくても、同時に来たメモがあれば、空の文言は出ていない
      () => firstCard() ?? emptyMessage(),
    );
  };
}

function cardBody(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`${cardSelector(id)} textarea`);
}

// そのメモのカードが画面にあれば、隣を覚える
export function rememberCardNeighbor(id: string): void {
  const textarea = cardBody(id);
  if (textarea) rememberNeighbor(textarea);
}

// そのメモのカードが、今の画面に描画してあるか(スクロールして見えない所にあっても、あるとみなす。
// 長い一覧で、まだ描画していないものは、ないとみなす。IncrementalList.svelte)
export function hasCard(id: string): boolean {
  return cardBody(id) !== null;
}

// そのメモのカードの本文(スマホでは行)を選ぶ(戻したカード。画面に出た後に呼ぶ)。
// 選べたかを返す(カードがあっても、止めた所の中なら選べない)
export function focusCard(id: string): boolean {
  return tryFocus(bodyOrRow(cardBody(id)));
}

// そのメモのカードの画像(大きく見るボタン)を選ぶ(元に戻した画像。画面に出た後に呼ぶ)。選べたかを返す
export function focusCardImage(id: string, imageId: string): boolean {
  const image = `[data-image="${CSS.escape(imageId)}"]`;
  return tryFocus(document.querySelector<HTMLElement>(`${cardSelector(id)} ${image} button`));
}

// 選んでいる知らせのボタンが消えるとき(消える前に呼ぶ)に、そのメモのカードの行を選ぶ。カードも同時に消えるなら、隣の行。
// 端末によらず入力欄を選ばないのは、focusNeighborRowIfLost と同じ
export function focusCardRowOrNeighborIfLost(id: string): void {
  neighbor = undefined;
  rememberCardNeighbor(id);
  void focusIfLost(() => [
    document.querySelector<HTMLElement>(rowSelector(id)),
    ...neighborPlaces(false),
  ]);
}

// そのメモのカードの行を選ぶ(追加したカード・「完了」を押したカード。追加したカードは、画面に出た後に呼ぶ)。行がなければ、見出しを選ぶ。
// 本文ではなく行にするのは、入力欄を選ぶとスマホでキーボードが出るため(MemoForm.svelte・MemoCard.svelte)
export function focusCardRow(id: string): void {
  focusFirst(document.querySelector<HTMLElement>(rowSelector(id)));
}
