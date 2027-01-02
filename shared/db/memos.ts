import { MEMO_FIELDS, withChanges, type MemoChanges, type MemoField } from "../api";
import { changedImageIds } from "../image";
import type { Memo } from "../memo";
import { connection, getByIds, readImages } from "./connection";
import { dropDraft } from "./drafts";
import { addImages, dropRemovedImages, type AttachedImage } from "./images";
import { mergeChange, writeWithOutbox } from "./outbox";
import { assertReceived } from "./received";
import { dropUnsaved } from "./schema";

export async function getAllMemos(): Promise<Memo[]> {
  return (await connection()).getAll("memos");
}

// その ID のメモを、1つのトランザクションで読む(端末にないものは除く)
export function getMemosByIds(ids: readonly string[]): Promise<Memo[]> {
  return getByIds("memos", ids);
}

// 前に端末にあったメモ(before)から変わった項目。端末になかった(新しいメモ)なら全部
function changesFrom(before: Memo | undefined, after: Memo): MemoChanges {
  const imageIds = changedImageIds(before?.images ?? [], after.images);
  if (!before) return { changed: MEMO_FIELDS, imageIds };
  const changed = MEMO_FIELDS.filter((field) =>
    field === "images" ? imageIds.length > 0 : before[field] !== after[field],
  );
  return { changed, imageIds };
}

// メモを保存する。fields は手元で変えた項目で、端末の今の行に、その項目だけを重ねて書く(省くと全部)。
// imageIds は、そのうち付けた・外した画像の ID で、画像は、これだけを重ねる(省くと、一覧を丸ごと)。
// 変えていない項目・画像は今の行のまま残す(保存より先に、受け取りがほかの端末の変更を書いていても、古い値で戻さないように)。
// 端末になければ、全部の項目を渡したとき(新しいメモ)だけ、メモをそのまま書く。一部の項目だけなら、ほかのタブや受け取りで
// 消された後のため、何も書かない(書くと消したメモが戻り、まだ送っていない削除も送信待ちから消えて、どの端末でも戻るため)。
// サーバから受け取り終えるまでは、消されたとは限らないため、失敗とする(assertReceived)。
// 新しいメモなら、同じ ID の書きかけを一緒に消し、その画像を引き継ぐ(別々に書くと、間で閉じたときに、追加したメモが書きかけにも残って2つになるか、
// どちらにも残らないため)。
// 前に付いていて外れた画像は、端末から消す。送信待ちには、前の内容から変わった項目を覚える(サーバで、その項目だけを書き換えるため)。
// added は、memo に付けたばかりの画像の中身。同じトランザクションで書く(別々に書くと、間で閉じたときに、メモに付かず、
// 誰も片付けない画像が残るため)。1枚でも書けなければ、メモも書けない
// 返す Promise は、書いた行(written)・消された後で何も書かなかった(gone)・失敗した(failed)のどれかで解決する
export type PutMemoResult = { kind: "written"; memo: Memo } | { kind: "gone" } | { kind: "failed" };

export function putMemo(
  memo: Memo,
  fields: readonly MemoField[] = MEMO_FIELDS,
  added: readonly AttachedImage[] = [],
  imageIds?: readonly string[],
): Promise<PutMemoResult> {
  const stored = readImages(added);
  return writeWithOutbox(
    "memos",
    memo.id,
    async (memos, stores) => {
      // 消す前に待つ(readImages)
      const addedRows = await stored;
      const before = await memos.get(memo.id);
      const isGone = !before && MEMO_FIELDS.some((field) => !fields.includes(field));
      if (isGone) await assertReceived(stores.meta, "memos");
      // 消された後でも消す(残すと、サインアウトが、送れていないものとして数える)
      if (fields.includes("body")) await dropUnsaved(stores.meta, memo.id);
      if (isGone) return null;
      const next = before ? withChanges(before, memo, { changed: fields, imageIds }) : memo;
      await dropRemovedImages(stores, before?.images ?? [], next.images);
      await addImages(stores, addedRows);
      if (!before) await dropDraft(stores, memo.id, next.images);
      await memos.put(next);
      return { next, changes: changesFrom(before, next) };
    },
    (written, current) =>
      written
        ? { store: "memos", op: "patch", ...mergeChange(current, written.changes) }
        : undefined,
  ).then((written): PutMemoResult => {
    if (written === null) return { kind: "gone" };
    if (written === undefined) return { kind: "failed" };
    return { kind: "written", memo: written.next };
  });
}

// メモを消す。付いていた画像も、端末から消す。同じ ID の書きかけも消す(追加したメモを一度も書けないまま消したときに、書きかけに戻らないように)。
// 返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export async function deleteMemo(id: string): Promise<boolean> {
  const written = await writeWithOutbox(
    "memos",
    id,
    async (memos, stores) => {
      await dropRemovedImages(stores, (await memos.get(id))?.images ?? [], []);
      await memos.delete(id);
      await dropDraft(stores, id);
      await dropUnsaved(stores.meta, id);
      return true;
    },
    () => ({ store: "memos", op: "delete" }),
  );
  return written === true;
}
