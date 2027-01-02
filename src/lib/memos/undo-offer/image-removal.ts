import { getUnsaved, type Unsaved } from "#shared/db";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { isEmptyMemo, type Memo } from "#shared/memo";
import { RemovedImages } from "./removed-images.svelte";

// 画像を外すのに、メモの一覧と保存(memos.svelte.ts)に頼むこと
type MemoStore = {
  // 一覧の中のメモ(なければ undefined)
  readonly find: (id: string) => Memo | undefined;
  // 端末に残る本文(長すぎる本文は保存しないため、画面の本文と違うことがある)
  readonly storedBody: (memo: Memo) => string;
  // 画像を、端末に書いている最中か
  readonly isWriting: (imageId: string) => boolean;
  // そのメモの画像を端末に書き終えるまでの待ち(書いていなければ undefined)
  readonly imagesWritten: (memoId: string) => Promise<unknown> | undefined;
  // メモ(find で得た、今のもの)の画像を変えて、すぐ保存する
  readonly setImages: (memo: Memo, images: readonly MemoImage[]) => void;
};

// カードで外した画像(removed)を、いつ本当にメモから外すか・画像をメモに戻すかを決める。
// 外すのは、取り消しを出し終えた・画面が裏に回った・ほかのメモの画像を外したとき等。閉じる前に外した分は、サーバの変更を受け取った後
export function connectImageRemoval({
  find,
  storedBody,
  isWriting,
  imagesWritten,
  setImages,
}: MemoStore) {
  const removed = new RemovedImages(() => commitRemoved());
  // 隠している画像を外すのを、サーバの変更を次に受け取り終えるまで待つか(閉じる前に外した分。finishRemoval)
  let removalWaits = false;

  // 隠している画像を、本当にメモから外して保存する。
  // 外すとメモが空になるなら、外さずに隠したままにする(中身がその画像だけだったメモを、戻せない形で失わないように。
  // 空のままカードから離れたら、画像ごとゴミ箱に入れる。memos.svelte.ts の trashEmptied)。
  // 端末に書いている最中の画像しか残らないときも、書けなければ空になるため、書き終えてから確かめ直す
  // (待つ間に元に戻した・続けて外した・ほかのメモの画像を外したら、その分の取り消しを出しているため、外さない)
  function commitRemoved(): void {
    const memo = removedMemo();
    if (!memo) return;
    if (emptyWithoutRemoved()) {
      const { hidden } = removed;
      void imagesWritten(memo.id)?.then(() => {
        if (removed.hidden === hidden) commitRemoved();
      });
      return;
    }
    const { images } = removed.visible(memo);
    removed.stopHiding();
    setImages(memo, images);
  }

  // 隠している画像のメモ(隠していない・もうないなら undefined)
  function removedMemo(): Memo | undefined {
    return removed.memoId === null ? undefined : find(removed.memoId);
  }

  // 隠している画像を外すと、メモが空になるか。書いている最中の画像は、中身に数えない。
  // 端末に残る本文で確かめる(長すぎる本文は保存しないため、画面では空でなくても、端末では空のことがある)。
  // kept は、閉じる前に保存し終えず、まだ重ねていない本文(後で重なるため、あれば、これで確かめる)
  function emptyWithoutRemoved(kept?: string): boolean {
    const memo = removedMemo();
    if (!memo) return false;
    const { images } = removed.visible(memo);
    return isEmptyMemo(
      kept ?? storedBody(memo),
      images.filter((image) => !isWriting(image.id)).length,
    );
  }

  // 取り消しを出し終えた後も隠している画像を、外せるようになっていれば外す(外すと空になるメモが、空でなくなった等)
  function commitExpired(): void {
    if (removed.offered.length === 0 && !removalWaits) commitRemoved();
  }

  // 外した画像を、もう元に戻せないようにする(ほかのメモの画像を外した・メモをゴミ箱に入れた)。外すとメモが空になるなら、画像をメモに戻す。
  // 付け直した画像と合わせて上限を超えるなら、もう元に戻せなかった分は戻さずに外す(付け直した分だけが残るように)。
  // 残るものがなければ、外さない(ほかの端末の画像と合わさって、上限を超えていたメモ)
  function endRemoval(): void {
    commitRemoved();
    const memo = removedMemo();
    if (memo && memo.images.length > MAX_IMAGES) {
      const restorable = removed.restorable(memo);
      if (restorable.length > 0) setImages(memo, restorable);
    }
    removed.clear();
  }

  // 隠している画像のうち、もうメモにないもの(ほかの端末で外された・端末に書けなかった)を忘れる(元に戻せないため)
  function forgetLostImages(): void {
    const memo = removedMemo();
    if (memo) removed.forgetLost(memo);
  }

  // 読み込み直す・閉じる前に外した画像があれば、続きから隠す。本当に外すのは、サーバの変更を受け取った後(finishRemoval)。
  // もうないメモ・もう外れていた画像の控えは捨てる。外すと空になるメモは、画像を付けたままにする
  // (カードを選んだまま閉じると、カードがゴミ箱に入れ始めるが、ふつうは書き終わらず、画像の付いたメモが残る。card-focus.svelte.ts)
  function resumeRemoval(unsaved: readonly Unsaved[]): void {
    const { note } = removed;
    if (!note) return;
    const memo = find(note.memoId);
    removed.resume(note);
    if (memo) removed.forgetLost(memo);
    const kept = unsaved.find(({ id }) => id === note.memoId)?.text;
    if (!memo || emptyWithoutRemoved(kept)) removed.clear();
    removalWaits = removed.memoId !== null;
  }

  return {
    // 外して、まだ本当には外していない画像
    removed,
    commitRemoved,
    emptyWithoutRemoved,
    commitExpired,
    endRemoval,
    forgetLostImages,
    resumeRemoval,

    // 閉じる前に外した画像を、次に受け取り終えたときに外すか(finishRemoval)
    get removalWaits(): boolean {
      return removalWaits;
    },

    // ほかの端末・タブの変更を、一覧に出した後。wasEmpty は、出す前の emptyWithoutRemoved
    afterOutsideChanges(wasEmpty: boolean): void {
      forgetLostImages();
      // ほかで本文・残りの画像を消されて、外した画像だけが中身になった。隠したままだと、選んでいない空のカードが残るため、画像をまた出す
      if (!wasEmpty && emptyWithoutRemoved()) removed.clear();
      commitExpired();
      // ほかでゴミ箱に入れられた
      if (removedMemo()?.trashedAt != null) endRemoval();
    },

    // 画面がなくなる(閉じる・読み込み直す)前。外した画像は、控えだけを残し、次に開いて、サーバの変更を受け取った後に外す。
    // ここで外すと、オフラインで閉じたときに、ほかの端末で本文や残りの画像が消されていても分からず、メモが空になることがあるため
    postponeRemoval(): void {
      removed.endOffer();
      removalWaits = removed.memoId !== null;
    },

    // 画像を1枚外し、少しの間だけ取り消しを出す。続けて外したら、まとめて元に戻せる(ほかのメモの画像を外したら、前のメモの分は、もう戻せない)。
    // 保存するのは、取り消しを出し終えてから。外した画像は、そのときに端末から消え、サーバからは毎日の定期処理で消える
    removeImage(id: string, imageId: string): void {
      const memo = find(id);
      if (!memo || !removed.visible(memo).images.some((image) => image.id === imageId)) return;
      if (removed.memoId !== id) endRemoval();
      removalWaits = false;
      removed.add(id, imageId);
    },

    // 閉じる前に外した画像を、本当に外す。サーバの変更を受け取り終えてから呼ぶ(sync.ts。理由は postponeRemoval)。
    // まだ重ねていない本文(ほかのタブがカードを使っている等)があれば、次に受け取り終えるまで待つ(本文が消されていると、外した後に重なって、画像ごと失うため)
    async finishRemoval(): Promise<void> {
      if (!removalWaits) return;
      if ((await getUnsaved()).some(({ id }) => id === removed.memoId)) return;
      removalWaits = false;
      commitExpired();
    },

    // 外した画像を、元の並びに戻す
    undoRemoveImages(): void {
      if (removed.offered.length === 0) return;
      removed.undo();
      commitExpired();
    },
  };
}
