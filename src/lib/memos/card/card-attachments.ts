import { Attachments } from "../../images/attach/attachments.svelte";

// カードで付け足す画像(Attachments)を、同じメモのカードで共有する。添付している間やファイルを選ぶ画面を開いている間に、
// 画面を移って戻る等で、同じメモの新しいカードができるため。分けると、新しいカードは、画像が来ることを知らず、空のメモを消してしまう。
// cards: 出ているカード。それぞれが、自分を選んでいるかを答える
type Shared = { readonly attachments: Attachments; readonly cards: Set<IsSelected> };
type IsSelected = () => boolean;

// カードを出したことのあるメモの分(メモの ID ごと)。カードが消えても残す(選んだファイルが、後から届くことがあるため)。
// カードの中で作った関数は、カードが出ている間だけ持つ(cards)。残すもの(attachments)に持たせると、消えたカードの要素まで、全てメモリに残る
const shared = new Map<string, Shared>();

// カードが出た。attached: メモに付いている画像の枚数を返すもの(カードの外で作ったもの。上の理由)
export function openCardAttachments(
  memoId: string,
  attached: (memoId: string) => number,
  isSelected: IsSelected,
): Attachments {
  const entry = shared.get(memoId) ?? {
    // () => attached(memoId) と書かない。ビルドで縮めると、openCardAttachments の中身が MemoCard.svelte の中に移り、
    // その関数も、カードの中で作ったものになるため(上の理由)。テストは縮めずに動かすため、書き替えても失敗しない
    attachments: new Attachments(attached.bind(null, memoId)),
    cards: new Set(),
  };
  shared.set(memoId, entry);
  entry.cards.add(isSelected);
  entry.attachments.enterScreen();
  return entry.attachments;
}

// カードが消えた(画面が替わるときは、新しいカードが出た後のこともある)。tell: この後の、付けられなかった知らせの伝え方
export function closeCardAttachments(
  memoId: string,
  isSelected: IsSelected,
  tell: (message: string) => void,
): void {
  const entry = shared.get(memoId);
  entry?.cards.delete(isSelected);
  if (entry?.cards.size === 0) entry.attachments.leaveScreen(tell);
}

// そのメモの、出ているカードを選んでいるか
export function isCardSelected(memoId: string): boolean {
  return [...(shared.get(memoId)?.cards ?? [])].some((isSelected) => isSelected());
}
