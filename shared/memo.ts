import type { MemoImage } from "./image";
import { LOCALE } from "./locale";
import { isBlank } from "./text";

// メモの形と決まり。画面・端末の保存・通信・サーバのどこからでも使うため、画面の状態(memos.svelte.ts)とは分けて置く
export type Memo = {
  readonly id: string;
  readonly body: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  // ゴミ箱に入れた時刻。null ならゴミ箱に入っていない。
  // ゴミ箱に入れる・戻すは、本文の編集と同じく、メモの変えた項目として送る(削除とは別。削除は生き返らせないため)
  readonly trashedAt: number | null;
  // 入っているカテゴリの ID。null なら未分類。消えたカテゴリの ID のままのこともある(画面では未分類として出す)
  readonly categoryId: string | null;
  // 付けた画像(付けた順)。なければ空
  readonly images: readonly MemoImage[];
};

// メモが今入っているカテゴリの ID。入っているカテゴリが消えていれば、未分類(null)とみなす。
// existing は、今あるカテゴリの ID。画面のカテゴリの画面と、外部用の API の絞り込みの両方がこれを使い、判定が食い違わないようにする
export function categoryOf(
  memo: Pick<Memo, "categoryId">,
  existing: ReadonlySet<string>,
): string | null {
  return memo.categoryId !== null && existing.has(memo.categoryId) ? memo.categoryId : null;
}

// そのカテゴリ(null なら未分類)に今入っているメモだけを、並びを変えずに取り出す
export function inCategory<M extends Pick<Memo, "categoryId">>(
  memos: readonly M[],
  categoryId: string | null,
  existing: ReadonlySet<string>,
): M[] {
  return memos.filter((memo) => categoryOf(memo, existing) === categoryId);
}

// 空のメモ: 本文が空(空白・改行だけ)で、画像も付いていない。画像だけのメモは空ではない。
// 書く欄(空なら追加しない)とカード(空にして離れたら消す)の両方がこれを使い、判定が食い違わないようにする
export function isEmptyMemo(body: string, imageCount: number): boolean {
  return isBlank(body) && imageCount === 0;
}

// ゴミ箱に残す日数。過ぎたメモは、サーバの定期処理(worker/trash.ts)が完全に削除する。ゴミ箱の画面の説明にも使う
export const TRASH_DAYS = 30;

// 本文の長さの上限(文字数。JS の length と同じ数え方)。サーバはこれを超える本文を 400 で受け付けない。
// D1 の1行あたりの上限(約2MB)に確実に収めるため。一時メモには十分な長さ
export const MAX_BODY_LENGTH = 100_000;

export function isTooLong(body: string): boolean {
  return body.length > MAX_BODY_LENGTH;
}

// 長すぎるときに出す、今の文字数と上限(例: 123,456 / 100,000文字)。
// 桁区切りは画面の言葉に合わせる(LOCALE。端末の言語の設定に任せると、ドイツ語では 123.456 のように変わるため)
export function lengthLabel(body: string): string {
  return `${body.length.toLocaleString(LOCALE)} / ${MAX_BODY_LENGTH.toLocaleString(LOCALE)}文字`;
}

// lengthLabel を読み上げるときの文(例: 123,456文字、上限100,000文字)。「/」は「スラッシュ」と読まれるため、言葉にする
export function spokenLengthLabel(body: string): string {
  return `${body.length.toLocaleString(LOCALE)}文字、上限${MAX_BODY_LENGTH.toLocaleString(LOCALE)}文字`;
}
