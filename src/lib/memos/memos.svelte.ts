import { MEMO_FIELDS, pickFields, type MemoField } from "#shared/api";
import {
  deleteMemo,
  getAllMemos,
  getMemosByIds,
  getUnsaved,
  hasReceived,
  isClosed,
  isKeptTooLong,
  keepUnsaved,
  putImage,
  putMemo,
  takeUpUnsaved,
  type AppliedChanges,
  type AttachedImage,
  type PutMemoResult,
  type Unsaved,
} from "#shared/db";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { SECOND_MS } from "#shared/time";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { categoryOf, isEmptyMemo, isTooLong, type Memo } from "#shared/memo";
import { addMissing, findById, indexById } from "../by-id";
import type { ResizedImage } from "../images/resize";
import { connectOtherTabs } from "../sync/other-tabs";
import { PAUSE_MS } from "./edit-history.svelte";
import { cardsInUse, holdCard } from "../storage/card-locks";
import { RemovedImages, type RemovedFrom } from "./undo-offer/removed-images.svelte";
import { UndoOffer } from "./undo-offer/undo-offer.svelte";
import { setEditing, setWriteFailed, waitForEditsInAllTabs } from "../storage/edit-locks";
import { cancelRetry, RETRY_DELAY_MS, writeWithRetry } from "../storage/retry-write";
import { CHANGE_CHANNELS } from "#shared/change-notice";
import { takeUpJustTyped } from "#shared/take-up-just-typed";

// 編集は入力のたびに保存せず、手が止まるまで間を置いてまとめて保存する
export const SAVE_DELAY_MS = PAUSE_MS;
// 手が止まらなくても、打ち始めてからこれだけたてば保存する。打ち続けている間も、ほかのタブと端末に届くように
// (この端末には、打つたびに残している。keepBody)。
// 短くするほど早く届くが、保存のたびに本文を丸ごと送るため、選んだ値
export const MAX_SAVE_WAIT_MS = 3 * SECOND_MS;

// このタブのメモ。ゴミ箱の中のものも含め、書いた時刻の新しい順に持つ。
// $state.raw にし、変えるときは配列ごと置き換える($state のプロキシ越しでは、一覧をたどるのが何倍も遅く、数千件をまとめて変えると画面が止まるため)
let all = $state.raw<readonly Memo[]>([]);
// カードで外して、まだ本当には外していない画像。一覧には、除いたメモを出す
const removed = new RemovedImages(() => commitRemoved());
// 端末に書き終えるまで、一覧に出さない画像の ID(ほかの処理では、もうメモに付いているものとして扱う)。
// - カードで付けた画像: 出た画像は、すぐに閉じても残るように
// - 追加したメモの画像: 初めから出し、一緒に書けずに1枚ずつ書き直す間だけ隠す(storeWithImages)
// 画像だけを書けて、メモを書けなかったときは出す(メモは、少し置いて書き直し、その間は、端末に保存できなかった知らせを出すため)。
// ゴミ箱の一覧では除かない(書き直す間に開くと、次に読み直すまで読めなかった印が出ることがあるが、画像は残るため)
const hiddenUntilWritten = new SvelteSet<string>();
// 隠している画像を外すのを、サーバの変更を次に受け取り終えるまで待つか(閉じる前に外した分。finishRemoval)
let removalWaits = false;
const list = $derived.by(() => {
  const outside = all.filter((memo) => memo.trashedAt === null);
  const shown = removed.memoId === null ? outside : outside.map((memo) => removed.visible(memo));
  if (hiddenUntilWritten.size === 0) return shown;
  const isShown = ({ id }: MemoImage) => !hiddenUntilWritten.has(id);
  return shown.map((memo) =>
    memo.images.every(isShown) ? memo : { ...memo, images: memo.images.filter(isShown) },
  );
});
const trashed = $derived(
  all
    .filter((memo): memo is Memo & { trashedAt: number } => memo.trashedAt !== null)
    .sort((a, b) => b.trashedAt - a.trashedAt),
);
let loaded = $state(false);
// サーバのメモを、初めから終わりまで一度でも受け取り終えたか(この端末で。受け取ったのがほかのタブでも)
let received = $state(false);
// ほかの端末・タブの変更を、一覧に出した回数
let arrivals = $state(0);
// 本文を直すと変わる項目
const BODY_FIELDS: readonly MemoField[] = ["body", "updatedAt"];
// 待っている保存(メモの ID ごと)。deadline は、打ち続けていても保存する時刻
const pendingSaves = new Map<string, { timer: ReturnType<typeof setTimeout>; deadline: number }>();
// 手元で変えて、まだ保存していない項目(メモの ID ごと)。保存では、この項目だけを端末に書く(putMemo)
const changed = new Map<string, Set<MemoField>>();
// 端末に書き込んでいる最中の項目(メモの ID ごとに、書き込み終えていない保存の項目を合わせたもの。最後に始めた保存で置き換える)。
// 書き込む前に始まった受け取りは、この保存より前の値を持つため、書き込み終えるまでは、まだ保存していない項目と同じく、その項目を上書きさせない(applyOutsideChanges)
const writing = new Map<string, ReadonlySet<MemoField>>();
// 本文が長すぎる間(サーバが受け付けないため、保存しない)、最後に保存できた本文(メモの ID ごと)。
// 画面の一覧には打った長い本文を出し、端末へは、本文だけここに戻して保存する。長い本文は、別に残す(keepUnsaved)。短くしたら外す
const heldBodies = new Map<string, string>();
// そのうち、この画面で打ったのではなく、端末に残っていたものを出しているメモの ID。違う本文が届いたら(ほかでゴミ箱に入れたときも)、届いた方を出す
// (端末に残した長い本文も、受け取ると消える。閉じていた間にほかの端末で直した本文を隠し、気付かずに上書きしないように)。
// 出した後も heldBodies に残るが、出している本文と同じため、何も変わらない
const reopenedBodies = new Set<string>();
// 本文の欄を選んでいるメモの ID と、選んでいる間に外から届いた本文(まだ画面に出していないもの。メモの ID ごと)。
// 手を止めている間に替えると、カーソルが動き、変換も切れるため、欄から離れるまで出さない(focusBody・blurBody)。
// 届いたことは画面に伝える(カードが、取り消しの履歴を消すため)
let focusedBody: string | null = null;
const deferredBodies = new SvelteMap<string, string>();
// 付けた画像を端末に書き終えるまでの待ち(メモの ID ごと)。そのメモの後の保存は、これを待ってから書く
// (書けなかった画像を外してから保存し、中身がどこにもない画像をメモが指さないように)
const imageWrites = new Map<string, Promise<unknown>>();
// 端末に書いている最中の画像と、書けなかった画像の ID
const writingImages = new Set<string>();
const failedImages = new Set<string>();
// 付けた画像(縮めたもの)。端末に書けなかった画像は、付けたときに渡したもののまま onUnsaved に渡す(付けた画面が、どの画像が付かなかったかを伝える)。
// そのため追加したメモが空になったら(画像だけのメモ)、onEmptied を呼ぶ
type ImagesToStore = {
  readonly images: readonly AttachedImage[];
  readonly onUnsaved?: (images: readonly ResizedImage[]) => void;
  readonly onEmptied?: () => void;
};
// このタブで消した・ほかで消されたと分かったメモ。消す前に始まった受け取り・読み直しが届けても、一覧に戻さない
// (サーバでも消えたままで、同じ ID で戻ることはないため)。このタブで消せなかった間は外す(端末には残っているため)
const gone = new Set<string>();
// 直前にゴミ箱に入れたメモの取り消し。takesFocus は、出たら「元に戻す」を選ぶか(moveToTrash)。
// ゴミ箱に入れるのはふつうの編集なのですぐ保存し、取り消すときは、ゴミ箱から戻す編集を送る
const trashOffer = new UndoOffer<{ memoId: string; takesFocus: boolean }>();

// 何ページにも分かれた受け取りの途中で、端末に書いて、まだ一覧に出していない、新しいメモの ID(applyReceived)
let unshown: string[] = [];

// ほかのタブとの知らせ(other-tabs.ts)
const otherTabs = connectOtherTabs<Memo>(CHANGE_CHANNELS.memos, getMemosByIds, (changes) => {
  memos.applyOutsideChanges(changes);
  void checkReceived();
});

// ほかのタブが受け取り終えていないかを、知らせが届くたびに、端末で確かめる。
// このタブに、まだ一覧に出していないメモがある間は、確かめない(一覧に足りないのに、メモがないと伝えないように。出し終えた後に、確かめ直す。showUnshown)。
// 知らせがいくつも溜まっていたら、後の知らせのメモも出し終えてから、受け取り終えたとする
async function checkReceived(): Promise<void> {
  if (received || unshown.length > 0) return;
  try {
    if (await hasReceived("memos")) otherTabs.afterShowing(() => (received = true));
  } catch (error) {
    // 端末の保存を譲った後等。次の知らせで確かめ直す
    console.error(error);
  }
}

// 変えた項目(fields)を端末に保存し、書き込み終えたら、ほかのタブにも知らせる。
// 書けなかったら、その項目をまだ保存していないことに戻し、少し置いて書き直す(保存は変えた項目だけを書くため、
// 戻さないと、書けなかった内容は読み込み直すと失われる。
// 書き直しを待たせるのは、端末に保存できなかった知らせを書き直せるまで出し、画面を離れるときの保存とサインアウトの待ちに、ほかの編集と同じく数えるため)。
// 受け取り終えていて、端末に行がもうなければ、ほかで消されたメモとして一覧から外す(消す前に始まった読み直しで、画面に戻っていたため。
// 書き直しても書けず、サインアウトでも書けていないメモと数えられてしまう)。
// toStore: 付けたばかりの画像(メモと一緒に書く)。
// 返す Promise は、書き終えたら(書けなくても)解決する
function storeMemo(
  memo: Memo,
  fields: Iterable<MemoField>,
  toStore?: ImagesToStore,
): Promise<void> {
  const stored = [...fields];
  const inFlight = new Set([...(writing.get(memo.id) ?? []), ...stored]);
  writing.set(memo.id, inFlight);
  updateEditsLock();
  // 待つ前に決める(書くときには、別の画像を隠していることがあるため)
  const restorable = removed.restorable(memo);
  const put = (added?: readonly AttachedImage[]): Promise<PutMemoResult> => {
    const written = (images: readonly MemoImage[]) =>
      images.filter((image) => !failedImages.has(image.id));
    const images = written(memo.images);
    // もう元に戻せない、隠している画像と合わせて上限を超えるなら、その分は書かない(サーバが受け付けないため。addImages)
    return putMemo(
      { ...memo, images: images.length > MAX_IMAGES ? written(restorable) : images },
      stored,
      added,
    );
  };
  // 画像を書き終えるのを待つ間に一覧から外れたら、書かない(ほかで消された・画像が全て書けず空になった新しいメモを、作り直さないように)
  const putIfListed = (added?: readonly AttachedImage[]): Promise<PutMemoResult> =>
    indexOf(memo.id) === -1 ? Promise.resolve({ kind: "gone" }) : put(added);
  const earlier = imageWrites.get(memo.id);
  const together = earlier
    ? earlier.then(() => putIfListed(toStore?.images))
    : put(toStore?.images);
  const writes = toStore
    ? storeWithImages(memo.id, toStore, together, () => putIfListed())
    : together;
  return writes.then((result) => {
    if (writing.get(memo.id) === inFlight) writing.delete(memo.id);
    settleStored(memo.id, stored, result);
    // 書き直しを待たせてから外す(一度外すと、持ち直すまでに、サインアウトが排他で取れてしまう)
    updateEditsLock();
  });
}

// 端末に書いた結果を受けて、ほかのタブに知らせる・一覧から外す・書き直しを待たせる(storeMemo)
function settleStored(id: string, stored: readonly MemoField[], result: PutMemoResult): void {
  switch (result.kind) {
    case "gone":
      writing.delete(id);
      forget(id);
      break;
    case "written":
      otherTabs.notify({ saved: [result.memo.id], deleted: [] });
      // 書けなかった項目が、書き込んでいる間の別の保存に含まれず、まだ残っているかもしれないため、残りがなくなってから外す
      if (!changed.has(id)) setWriteFailed(id, false);
      if (stored.includes("images")) removed.dropNote(id);
      break;
    case "failed":
      if (indexOf(id) === -1) break;
      markChanged(id, ...stored);
      setWriteFailed(id, !isClosed());
      // 編集の保存を待っていれば、それが一緒に書く
      if (!isClosed() && !pendingSaves.has(id)) saveLater(id, RETRY_DELAY_MS);
      break;
  }
}

function updateEditsLock(): void {
  setEditing(pendingSaves.size > 0 || writing.size > 0);
}

// 手元で項目を変えた(次の保存で書く)
function markChanged(id: string, ...fields: MemoField[]): void {
  changed.set(id, new Set([...(changed.get(id) ?? []), ...fields]));
}

// 手元で変えて、まだ端末に書き込み終えていない項目(まだ保存していない・書き込んでいる最中の項目)
function editingFields(id: string): Set<MemoField> {
  return new Set([...(changed.get(id) ?? []), ...(writing.get(id) ?? [])]);
}

// 受け取った変更より、手元の値を残す項目(書き込み終えていない項目と、本文が長すぎる間の本文)
function keptFields(id: string): Set<MemoField> {
  return new Set([...editingFields(id), ...(heldBodies.has(id) ? (["body"] as const) : [])]);
}

// 付けた画像を、メモと一緒に書く(together。もう始めてある)。書けなければ(容量の不足等)、画像を1枚ずつ書き、
// 書けなかった画像を知らせ、画面のメモから外してから、書けた分だけを付けたメモを書く(putMemoAgain)。
// 画像を書き終えるまで、そのメモの後の保存を待たせる(imageWrites)
async function storeWithImages(
  memoId: string,
  { images, onUnsaved, onEmptied }: ImagesToStore,
  together: Promise<PutMemoResult>,
  putMemoAgain: () => Promise<PutMemoResult>,
): Promise<PutMemoResult> {
  for (const { id } of images) writingImages.add(id);
  const writeImages = async () => {
    const failed = (await together).kind === "failed";
    // もう消されたメモの画像は書かない(誰も片付けないため)
    if (failed && indexOf(memoId) !== -1) {
      // 追加したメモの画像も、いったん隠す。出したままだと、サムネイルが、まだ端末にない画像をサーバに聞きに行く。
      // オフライン等で聞けないと、次に読み直すまで(sync.ts の IMAGE_RETRY_MS)、読めなかった印が残る
      for (const { id } of images) hiddenUntilWritten.add(id);
      await Promise.all(images.map(storeImage));
    }
    for (const { id } of images) writingImages.delete(id);
    if (imageWrites.get(memoId) === done) imageWrites.delete(memoId);
    const unsaved = images.filter(({ id }) => failedImages.has(id));
    if (unsaved.length > 0) {
      onUnsaved?.(unsaved);
      dropFailedImages(memoId, onEmptied);
    }
    return failed;
  };
  const done = writeImages();
  imageWrites.set(memoId, done);
  // done を await で待たない(開発用のビルド(テストも)では、Svelte が await に手を加え、同じ done を待つ後の保存が、先に書くことがあるため)
  const result = await done.then((failed) => (failed ? putMemoAgain() : together));
  for (const { id } of images) hiddenUntilWritten.delete(id);
  return result;
}

async function storeImage({ id, large, thumb }: AttachedImage): Promise<void> {
  if (!(await putImage(id, { large, thumb }))) failedImages.add(id);
}

// 端末に書けなかった画像を、画面のメモから外す
function dropFailedImages(memoId: string, onEmptied?: () => void): void {
  const i = indexOf(memoId);
  if (i === -1) return;
  replaceAt(i, {
    ...all[i],
    images: all[i].images.filter((image) => !failedImages.has(image.id)),
  });
  forgetLostImages();
  if (isEmptyMemo(all[i].body, all[i].images.length)) onEmptied?.();
}

// 付けた画像の、メモに持たせる形
const toMemoImage = ({ id, width, height, type }: AttachedImage): MemoImage => ({
  id,
  width,
  height,
  type,
});

// 本文の欄を選んでいる間に届いた本文を出す(離れた後。また選んでいれば、次に離れるまで待つ)
function showDeferredBody(id: string): void {
  const body = deferredBodies.get(id);
  if (body === undefined || focusedBody === id) return;
  deferredBodies.delete(id);
  const i = indexOf(id);
  if (i !== -1) replaceAt(i, { ...all[i], body });
}

function newestFirst(list: Iterable<Memo>): Memo[] {
  return [...list].sort((a, b) => b.createdAt - a.createdAt);
}

function replaceAt(i: number, memo: Memo): void {
  all = all.with(i, memo);
}

function indexOf(id: string): number {
  return indexById(all, id);
}

// 端末に残っていた、長すぎて保存しない本文を、続きから直せるように出す
function showTooLong(unsaved: readonly Unsaved[]): void {
  for (const { id, text = "" } of unsaved.filter(isKeptTooLong)) {
    const i = indexOf(id);
    // 読み込んでいる間に、この画面で打っていれば、そちらを残す
    if (i === -1 || keptFields(id).has("body")) continue;
    heldBodies.set(id, all[i].body);
    reopenedBodies.add(id);
    replaceAt(i, { ...all[i], body: text });
  }
}

// 長すぎて保存しない本文を、端末に残す。後で保存しないため、残せなければ、ほかの書けなかった保存と同じく伝え、書き直し、サインアウトで数える
function keepTooLong(id: string): void {
  writeWithRetry(id, () => {
    const memo = findById(all, id);
    // ほかの端末でゴミ箱に入れたメモの分は、残さない(受け取ったときに捨てたため)
    if (!memo || memo.trashedAt !== null || !heldBodies.has(id)) return undefined;
    return keepUnsaved({ store: "memos", id, text: memo.body, updatedAt: Date.now() });
  });
}

// 本文を、保存より先に残す(keepUnsaved)。保存が終われば消える
function keepBody({ id, body, updatedAt }: Memo): void {
  void keepUnsaved({ store: "memos", id, text: body, updatedAt });
}

// listed: 一覧の中の、そのメモ(まとめて保存するときに渡す。1件ごとに一覧から探すと、件数の2乗の時間がかかるため)
// toStore・返す Promise は、storeMemo と同じ
async function saveNow(
  id: string,
  listed = findById(all, id),
  toStore?: ImagesToStore,
): Promise<void> {
  const fields = changed.get(id);
  changed.delete(id);
  if (!listed || !fields) return;
  const memo = { ...listed, body: heldBodies.get(id) ?? listed.body };
  // 打つたびに残した分は、画像を待っていた前の保存や、違う本文の受け取りが消していることがあるため、残し直す。
  // 長すぎる本文を残していれば、そのままにする(その方が新しいため)
  if (fields.has("body") && !heldBodies.has(id)) keepBody(memo);
  await storeMemo(memo, fields, toStore);
}

function saveLater(id: string, delay = SAVE_DELAY_MS): void {
  const waiting = pendingSaves.get(id);
  clearTimeout(waiting?.timer);
  const now = Date.now();
  const deadline = waiting?.deadline ?? now + Math.max(delay, MAX_SAVE_WAIT_MS);
  const timer = setTimeout(() => savePending(id), Math.min(delay, deadline - now));
  pendingSaves.set(id, { timer, deadline });
  updateEditsLock();
}

// 保存を待っていれば、待たずに保存する
function savePending(id: string): void {
  if (!pendingSaves.has(id)) return;
  cancelSave(id);
  void saveNow(id);
  updateEditsLock();
}

// ロックは外さない(すぐ保存するときは、外してから持ち直す間に、サインアウトに数えられずに消されないように)。
// 保存しないときは、呼んだ側で外す
function cancelSave(id: string): void {
  clearTimeout(pendingSaves.get(id)?.timer);
  pendingSaves.delete(id);
}

// 端末から消し、送信待ちに積み、書き込み終えたら、ほかのタブにも知らせる。
// 書けなかったら書き直す。書き直すまでに、ほかで戻されていれば、消さない
function deleteNow(id: string): void {
  writeWithRetry(id, () => {
    if (indexOf(id) !== -1) return undefined;
    gone.add(id);
    return otherTabs
      .notifyIfWritten(deleteMemo(id), { saved: [], deleted: [id] })
      .then((written) => {
        if (!written) gone.delete(id);
        return written;
      });
  });
}

// 隠している画像(removed)を、本当にメモから外して保存する。
// 外すとメモが空になるなら、外さずに隠したままにする(中身がその画像だけだったメモを、戻せない形で失わないように。
// 空のままカードから離れたら、画像ごとゴミ箱に入れる。trashEmptied)。
// 端末に書いている最中の画像しか残らないときも、書けなければ空になるため、書き終えてから確かめ直す
// (待つ間に元に戻した・続けて外した・ほかのメモの画像を外したら、その分の取り消しを出しているため、外さない)
function commitRemoved(): void {
  const i = removedIndex();
  if (i === -1) return;
  if (emptyWithoutRemoved()) {
    const { hidden } = removed;
    void imageWrites.get(all[i].id)?.then(() => {
      if (removed.hidden === hidden) commitRemoved();
    });
    return;
  }
  const { images } = removed.visible(all[i]);
  removed.stopHiding();
  void setImages(i, images);
}

// 隠している画像のメモの、一覧の中の位置(隠していない・もうないなら -1)
function removedIndex(): number {
  return removed.memoId === null ? -1 : indexOf(removed.memoId);
}

// 隠している画像を外すと、メモが空になるか。書いている最中の画像は、中身に数えない。
// 端末に残る本文で確かめる(長すぎる本文は保存しないため、画面では空でなくても、端末では空のことがある)。
// kept は、閉じる前に保存し終えず、まだ重ねていない本文(後で重なるため、あれば、これで確かめる)
function emptyWithoutRemoved(kept?: string): boolean {
  const i = removedIndex();
  if (i === -1) return false;
  const { id, body, images } = removed.visible(all[i]);
  const storedBody = kept ?? heldBodies.get(id) ?? deferredBodies.get(id) ?? body;
  return isEmptyMemo(storedBody, images.filter((image) => !writingImages.has(image.id)).length);
}

// 取り消しを出し終えた後も隠している画像を、外せるようになっていれば外す(外すと空になるメモが、空でなくなった等)
function commitExpired(): void {
  if (removed.offered.length === 0 && !removalWaits) commitRemoved();
}

// 外した画像を、もう元に戻せないようにする(ほかのメモの画像を外した・メモをゴミ箱に入れた)。外すとメモが空になるなら、画像をメモに戻す。
// 付け直した画像と合わせて上限を超えるなら、もう元に戻せなかった分は戻さずに外す(上限を超えると、送れなくなるため)
function endRemoval(): void {
  commitRemoved();
  const i = removedIndex();
  if (i !== -1 && all[i].images.length > MAX_IMAGES) void setImages(i, removed.restorable(all[i]));
  removed.clear();
}

// 隠している画像のうち、もうメモにないもの(ほかの端末で外された・端末に書けなかった)を忘れる(元に戻せないため)
function forgetLostImages(): void {
  const i = removedIndex();
  if (i !== -1) removed.forgetLost(all[i]);
}

// 読み込み直す・閉じる前に外した画像があれば、続きから隠す。本当に外すのは、サーバの変更を受け取った後(finishRemoval)。
// もうないメモ・もう外れていた画像の控えは捨てる。外すと空になるメモは、画像を付けたままにする
// (カードを選んだまま閉じると、カードがゴミ箱に入れ始めるが、ふつうは書き終わらず、画像の付いたメモが残る。card-focus.svelte.ts)
function resumeRemoval(unsaved: readonly Unsaved[]): void {
  const { note } = removed;
  if (!note) return;
  const memo = findById(all, note.memoId);
  removed.resume(note);
  if (memo) removed.forgetLost(memo);
  const kept = unsaved.find(({ id }) => id === note.memoId)?.text;
  if (!memo || emptyWithoutRemoved(kept)) removed.clear();
  removalWaits = removed.memoId !== null;
}

// メモをゴミ箱に入れた取り消しを出していれば、消す(戻した・完全に削除したとき。ほかの端末・タブでも)
function endTrashOffer(id: string): void {
  if (trashOffer.offered?.memoId === id) trashOffer.end();
}

// 消したメモを一覧から外し、そのメモについて持っているものも捨てる。ロックは呼んだ側で外す
function forget(id: string): void {
  dropPending(id);
  all = all.filter((memo) => memo.id !== id);
}

// 消したメモについて、一覧のほかに持っているものを捨てる(書き込んでいる最中の保存は、終われば外れる)。
// ロックは呼んだ側で外す(まとめて消すときに、1回で済ませるため)
function dropPending(id: string): void {
  // もう戻せないため、取り消しの表示を消す
  endTrashOffer(id);
  if (removed.memoId === id) removed.clear();
  cancelSave(id);
  changed.delete(id);
  // 書けなかった編集の印も外す。ほかで消されたなら、完全な削除も書き直さなくてよい
  cancelRetry(id);
  heldBodies.delete(id);
  deferredBodies.delete(id);
}

// メモ(ids)の、ゴミ箱に入れた時刻を変えて、すぐ保存する。保存を待っている編集も、ここで一緒に保存する
// 本文が長すぎる間なら、打った長い本文は捨て、最後に保存できた本文に戻す(ゴミ箱で、保存した本文と違うものを出さないように)
// 数千件のこともあるため、一覧は1回だけ置き換える
function setTrashedAt(ids: ReadonlySet<string>, trashedAt: number | null): void {
  if (removed.memoId !== null && ids.has(removed.memoId)) endRemoval();
  all = all.map((memo) =>
    ids.has(memo.id) ? { ...memo, body: heldBodies.get(memo.id) ?? memo.body, trashedAt } : memo,
  );
  for (const memo of all) {
    if (!ids.has(memo.id)) continue;
    cancelSave(memo.id);
    heldBodies.delete(memo.id);
    markChanged(memo.id, "trashedAt");
    void saveNow(memo.id, memo);
  }
}

// 添付した画像を変えて、すぐ保存する。保存を待っている編集も、ここで一緒に保存する
function setImages(
  i: number,
  images: readonly MemoImage[],
  toStore?: ImagesToStore,
): Promise<void> {
  const { id } = all[i];
  cancelSave(id);
  replaceAt(i, { ...all[i], images, updatedAt: Date.now() });
  markChanged(id, "images", "updatedAt");
  return saveNow(id, all[i], toStore);
}

// 本文を消して空のメモにした保存だけを、待っているか(書き直しを待っている、ゴミ箱への移動等もあれば、すぐ保存する)
function justEmptied(id: string): boolean {
  const memo = findById(all, id);
  const others = [...(changed.get(id) ?? [])].some((field) => !BODY_FIELDS.includes(field));
  return memo !== undefined && isEmptyMemo(memo.body, memo.images.length) && !others;
}

// 画面が裏に回る・サインアウトする前に、間を置いている保存を、全て済ませる。
// 外した画像も本当に外す(裏で止められると、次にアプリを開くまで、送られないため。もう元には戻せない)。
// 外すと空になるメモは、隠したままにする。閉じるとき(leavePage)は外さず、その後に裏に回っても外さない
function saveAllPending(): void {
  if (!removalWaits) commitRemoved();
  for (const id of pendingSaves.keys()) savePending(id);
}

// 画面がなくなる(閉じる・読み込み直す)前に、間を置いている保存を済ませる。
// 空にしたメモは、空にしたことだけを残し(打ったときに残した分は、消えていることがある。saveNow)、保存は待たせておく。閉じるときは、この後でカードが消し始め(deleteForever)、
// 保存を始めた後では、消すと決めたことを残す書き込みが間に合わないため。
// 外した画像は、控えだけを残し、次に開いて、サーバの変更を受け取った後に外す。
// ここで外すと、オフラインで閉じたときに、送るのがずっと後になり、その間にほかの端末で付いた画像を、古い並びで消すため(画像の並びは、丸ごと送る)
function leavePage(): void {
  removed.endOffer();
  removalWaits = removed.memoId !== null;
  for (const id of pendingSaves.keys()) {
    if (justEmptied(id)) keepBody(all[indexOf(id)]);
    else savePending(id);
  }
}

addEventListener("pagehide", leavePage);
document.addEventListener("visibilitychange", () => {
  // ほかのアプリに切り替えただけなら、カードは消えない。空にしたことも、すぐ保存して送る(そのまま止められると、
  // 後で再開したときに、ほかの端末で書いた本文を空で上書きするため)。閉じるときは、pagehide が先に届く
  if (document.visibilityState === "hidden") saveAllPending();
});

export const memos = {
  // 全てのメモ(ゴミ箱の外)。書いた時刻の新しい順
  get list(): readonly Memo[] {
    return list;
  },

  // ゴミ箱の中のメモ。ゴミ箱に入れた時刻の新しい順
  get trashed(): readonly Memo[] {
    return trashed;
  },

  // 端末の保存から読み終えたか(読み終えるまでは、メモがないとは言えない)。メモがないときの表示を、読み込みの間に出さないために使う
  get loaded(): boolean {
    return loaded;
  },

  // サーバのメモを一度でも受け取り終えたか(受け取り終えるまでは、端末になくても、メモがないとは言えない)
  get received(): boolean {
    return received;
  },

  // ほかの端末・タブの変更を、一覧に出した回数。一覧が変わったのが、ここでの操作か、ほかからの変更かを見分けるために使う
  // (ほかからの変更では、見ているカードを動かさない。IncrementalList.svelte)
  get arrivals(): number {
    return arrivals;
  },

  // 全てのタブで、保存を待っている編集を書き終えるまで待つ(waitForEditsInAllTabs)。このタブの分は、その場で保存する。
  // ほかのタブが取り消しを出している、外した画像は待たない(出したままにできるため、待つと終わらないことがある。画像はメモに残る)。
  // 返すのは、書けずに書き直しを待っているメモ・カテゴリ・書きかけの ID(全てのタブの分。なければ空)。待ちきれなければ、EditsHeldUpError を投げる
  saveAllTabs(): Promise<string[]> {
    saveAllPending();
    // この画面で打った長すぎる本文は、違う本文を受け取って端末から消えていても、画面にはあるため、残し直す(サインアウトで、黙って消さないように)
    for (const id of heldBodies.keys()) if (!reopenedBodies.has(id)) keepTooLong(id);
    return waitForEditsInAllTabs();
  },

  // IndexedDB から読み込んで一覧に足す。読み込みの前に追加されたメモは残す
  async load(): Promise<void> {
    const takenUp = await takeUpJustTyped("memos");
    // 受け取り終えたかを先に読む(間にほかのタブが受け取り終えても、足りない一覧で、メモがないと伝えないように)
    const [receivedBefore, unsaved, stored] = await Promise.all([
      hasReceived("memos"),
      getUnsaved(),
      getAllMemos(),
    ]);
    // 今の一覧は、読み終えてから写す(読んでいる間に書いたメモを落とさないように)
    const merged = [...all];
    addMissing(merged, stored);
    all = newestFirst(merged);
    if (receivedBefore) received = true;
    showTooLong(unsaved);
    // 長すぎる本文は重ならないため、外すと空になるかは、端末の行の本文で確かめる
    resumeRemoval(unsaved.filter((item) => !isKeptTooLong(item)));
    loaded = true;
    // 読む間に受け取ったものが先に一覧にあれば、重ねる前の本文のため、出し直す
    await otherTabs.showEverywhere(takenUp);
  },

  // メモのカードを選んだ。返す関数を呼ぶと、使い終えたことにする
  // (ロックで伝えることは、カードには見せない。画面の部品は、メモのことを、この状態だけに伝えるため)
  useCard(id: string): () => void {
    return holdCard(id);
  },

  // 閉じたタブが保存し終えずに残した本文を、端末のメモに重ね、一覧に出し、ほかのタブにも知らせる。
  // どこかのタブがカードを使っているメモは、残しておく(打っている途中の本文を、その度に保存して送らないように。打ち終えれば、そのタブが保存する)。
  // 空にして離れたまま消し終えなかったメモも消す。サーバの変更を受け取り終えてから呼ぶ(受け取る前だと、ほかで書いた本文ごと消すため。空にしたことを先に送っていれば、本文の編集と同じく、後から送った方が勝つ)
  async takeUpUnsaved(): Promise<void> {
    const except = await cardsInUse();
    await otherTabs.showEverywhere(await takeUpUnsaved("memos", { except, removesEmpty: true }));
  },

  // 書く。カテゴリを渡すと、そのカテゴリに入れる(省くと未分類)。画像(縮めたもの)を渡すと、付けた順に付ける。
  // 端末に書けなかった画像は onUnsaved に渡す。そのため空になったメモ(画像だけのメモ)は、保存せずに一覧から外す。
  // id は、書きかけから追加するときに、その ID を渡す。画像も、書きかけでの ID のまま渡す(端末の書きかけは、メモを書くのと同時に、画像をメモに渡して消える。shared/db/memos.ts の putMemo)
  add(
    body: string,
    categoryId: string | null = null,
    images: readonly AttachedImage[] = [],
    {
      onUnsaved,
      id = crypto.randomUUID(),
    }: { onUnsaved?: ImagesToStore["onUnsaved"]; id?: string } = {},
  ): Memo {
    const now = Date.now();
    const memo: Memo = {
      id,
      body,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      categoryId,
      images: images.map(toMemoImage),
    };
    all = [memo, ...all];
    // 空になったら(画像だけのメモ)、保存せずに一覧から外す(書く欄が空のメモを追加しないのと同じ)
    const onEmptied = () => {
      forget(id);
      updateEditsLock();
    };
    void storeMemo(
      memo,
      MEMO_FIELDS,
      images.length > 0 ? { images, onUnsaved, onEmptied } : undefined,
    );
    return memo;
  },

  // 本文が長すぎる(サーバが受け付けない)間は、メモには保存せず(書く欄で追加できないのと同じ)、端末に残しておいて、次に開いたときも出す。
  // その前に待っていた保存は、長くなる前の本文で済ませる。短くしたら、ふつうに保存する
  updateBody(id: string, body: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    // 届いていた本文は、打った本文で上書きする(入力中に届いたときと同じく、打った本文が後から送られて勝つ)
    deferredBodies.delete(id);
    if (isTooLong(body)) {
      if (!heldBodies.has(id)) heldBodies.set(id, all[i].body);
      reopenedBodies.delete(id);
      replaceAt(i, { ...all[i], body });
      keepTooLong(id);
      return;
    }
    heldBodies.delete(id);
    replaceAt(i, { ...all[i], body, updatedAt: Date.now() });
    markChanged(id, ...BODY_FIELDS);
    // 打つたびに残す。離れるときに残すのは、ほかの書き込み(受け取ったものの保存等)を待つ間に画面がなくなると、間に合わないため。
    // CPU を遅くしてスマホに合わせた Chromium で、1回に、500文字なら約1ミリ秒、上限の長さなら約3ミリ秒かかる(2026-12-30)
    keepBody(all[i]);
    saveLater(id);
  },

  // 本文の欄を選んだ。離れるまで、外から届いた本文は出さずに取っておく
  focusBody(id: string): void {
    focusedBody = id;
  },

  // 本文の欄から離れた(「完了」を押したときも)。待っている保存を済ませ、選んでいる間に届いた本文があれば出す(端末にはもう保存されているため、保存しない)。
  // 欄が消えるときにも呼ばれ、その最中は状態を変えられず(state_unsafe_mutation)、読むと変わる前の値が返るため、済んでから行う
  blurBody(id: string): void {
    if (focusedBody === id) focusedBody = null;
    // 空にしたメモは、少し待つ。カードからも離れたのなら、この後で消すため(deleteForever)
    queueMicrotask(() => {
      if (!justEmptied(id)) savePending(id);
    });
    // 書いた本文があれば、隠していた画像を外す。書いている間は外さない(書いたものを消して離れると、画像ごと戻せなくなるため)
    queueMicrotask(commitExpired);
    if (deferredBodies.has(id)) queueMicrotask(() => showDeferredBody(id));
  },

  // 本文の欄を選んでいる間に届いて、まだ出していない本文(なければ undefined)
  arrivedBody(id: string): string | undefined {
    return deferredBodies.get(id);
  },

  // メモに今付いている画像の枚数(ないメモは 0)。カードに渡したメモは、画面を書き換えるまで古いため、付けられる残りはこれで数える。
  // まだ一覧に出していない、端末に書いている途中の画像も数える
  imageCount(id: string): number {
    const memo = findById(all, id);
    return memo ? removed.visible(memo).images.length : 0;
  },

  // メモに付いていて、端末に書き終えるまで一覧に出していない画像の枚数。カードが、出すまで場所を空けておく(書き終えて出すのと同時に減る)
  hiddenImageCount(id: string): number {
    // 隠していなければ、メモを探さない(探すと、1文字打つたびに、出ている全てのカードが全部のメモを探すため)
    if (hiddenUntilWritten.size === 0) return 0;
    const memo = findById(all, id);
    if (!memo) return 0;
    return removed.visible(memo).images.filter((image) => hiddenUntilWritten.has(image.id)).length;
  },

  // 画像(縮めたもの)を後ろに付け足し、すぐ保存する。
  // 上限の枚数を超える分は付けず(サーバが受け付けず、送れなくなるため)、その枚数を返す。画面が先に止めるが、
  // 縮めている間に、ほかの端末やタブで画像が付くこともある。端末に書けなかった画像は onUnsaved に渡す。
  // 返す Promise は、端末に書き終えたら(書けなくても)解決する。付けた画像は、そのとき一覧に出ている
  async addImages(
    id: string,
    images: readonly AttachedImage[],
    onUnsaved?: ImagesToStore["onUnsaved"],
  ): Promise<number> {
    const i = indexOf(id);
    if (i === -1) return 0;
    const visible = removed.visible(all[i]).images;
    const attached = images.slice(0, Math.max(0, MAX_IMAGES - visible.length));
    if (attached.length === 0) return images.length;
    // 外した画像を元に戻すと上限を超えるなら(上限の枚数から外して、付け直した)、もう戻せないため、取り消しを出し終える。
    // 外した画像は、付けた画像を端末に書き終えるまで、隠したまま残す(書けなければ、隠した画像だけが中身のまま残る)
    if (all[i].images.length + attached.length > MAX_IMAGES) removed.endOffer();
    for (const image of attached) hiddenUntilWritten.add(image.id);
    const saved = setImages(i, [...all[i].images, ...attached.map(toMemoImage)], {
      images: attached,
      onUnsaved,
    });
    commitExpired();
    await saved;
    return images.length - attached.length;
  },

  // 画像を1枚外し、少しの間だけ取り消しを出す。続けて外したら、まとめて元に戻せる(ほかのメモの画像を外したら、前のメモの分は、もう戻せない)。
  // 保存するのは、取り消しを出し終えてから。外した画像は、そのときに端末から消え、サーバからは毎日の定期処理で消える
  removeImage(id: string, imageId: string): void {
    const memo = findById(all, id);
    if (!memo || !removed.visible(memo).images.some((image) => image.id === imageId)) return;
    if (removed.memoId !== id) endRemoval();
    removalWaits = false;
    removed.add(id, imageId);
  },

  // 取り消しを出している、カードで外した画像(なければ null)
  get removedImages(): RemovedFrom | null {
    const { memoId, offered: ids } = removed;
    return memoId === null || ids.length === 0 ? null : { memoId, ids };
  },

  // 閉じる前に外した画像を、次に受け取り終えたときに外すか(finishRemoval)
  get removalWaits(): boolean {
    return removalWaits;
  },

  // 閉じる前に外した画像を、本当に外す。サーバの変更を受け取り終えてから呼ぶ(sync.ts。受け取る前だと、ほかの端末で付いた画像を、古い並びで消すため)。
  // まだ重ねていない本文(ほかのタブがカードを使っている等)があれば、次に受け取り終えるまで待つ(本文が消されていると、外した後に重なって、画像ごと失うため)
  async finishRemoval(): Promise<void> {
    if (!removalWaits) return;
    const unsaved = await getUnsaved();
    if (unsaved.some((item) => item.id === removed.memoId && !isKeptTooLong(item))) return;
    removalWaits = false;
    commitExpired();
  },

  // 外した画像を、元の並びに戻す
  undoRemoveImages(): void {
    if (removed.offered.length === 0) return;
    removed.undo();
    commitExpired();
  },

  // 外した画像の取り消しの表示を、消えるまでの時間を止めて出したままにする・数え直す(UndoOffer)
  holdRemovedImages(): void {
    removed.hold();
  },
  releaseRemovedImages(): void {
    removed.release();
  },

  // 画像を外して空になったメモから離れた。中身だった画像ごとゴミ箱に入れ、取り消しを出す(完全に消すと、もう戻せないため)。
  // 離れて、ほかの所を選んだ後のため、「元に戻す」は選ばない。外した画像がなければ、何もせず false を返す
  trashEmptied(id: string): boolean {
    if (removed.memoId !== id) return false;
    memos.moveToTrash(id, { undoTakesFocus: false });
    return true;
  },

  // 取り消しを出している、ゴミ箱に入れたメモのID(一度に1つだけ。取り消しの表示に使う)
  get justTrashed(): string | null {
    return trashOffer.offered?.memoId ?? null;
  },

  // justTrashed の取り消しの表示が出たときに、「元に戻す」を選ぶか
  get undoTakesFocus(): boolean {
    return trashOffer.offered?.takesFocus ?? false;
  },

  // ゴミ箱に入れてすぐ保存し、少しの間だけ取り消しを出す(取り消せるのは直前の1つだけ)。
  // 直した時刻は変えない(本文を直したわけではないため)。
  // undoTakesFocus: 「元に戻す」を選ぶか(押したボタンがカードごと消えるため、ふつうは選ぶ)
  moveToTrash(id: string, { undoTakesFocus = true }: { undoTakesFocus?: boolean } = {}): void {
    const i = indexOf(id);
    if (i === -1 || all[i].trashedAt !== null) return;
    setTrashedAt(new Set([id]), Date.now());
    trashOffer.show({ memoId: id, takesFocus: undoTakesFocus });
  },

  // カテゴリを消すときに、中のメモ(ゴミ箱の外)をまとめてゴミ箱に入れ、すぐ保存する。取り消しは出さない
  // (カテゴリの削除は、確かめてから行うため)。入っているカテゴリは書き換えない(消したカテゴリは生き返らないため、
  // ゴミ箱から戻すと未分類として出る)。もうゴミ箱にあるメモは触らない。
  // 直前にゴミ箱に入れたメモがこのカテゴリのものなら、その取り消しの表示も消す(押すと、消したカテゴリではなく未分類に戻り、分かりにくいため)
  // existing は、今あるカテゴリの ID(消すカテゴリも含む)
  trashMemosIn(categoryId: string, existing: ReadonlySet<string>): void {
    const isIn = (memo: Memo) => categoryOf(memo, existing) === categoryId;
    const trashing = all.filter((memo) => isIn(memo) && memo.trashedAt === null);
    setTrashedAt(new Set(trashing.map(({ id }) => id)), Date.now());
    const { offered } = trashOffer;
    const undoable = offered && findById(all, offered.memoId);
    if (undoable && isIn(undoable)) trashOffer.end();
  },

  // ゴミ箱から戻して、すぐ保存する(元の位置は、書いた時刻で決まる)
  restore(id: string): void {
    const i = indexOf(id);
    if (i === -1 || all[i].trashedAt === null) return;
    setTrashedAt(new Set([id]), null);
    endTrashOffer(id);
  },

  // 取り消しの表示を、消えるまでの時間を止めて出したままにする・数え直す(UndoOffer)
  holdUndo(): void {
    trashOffer.hold();
  },
  releaseUndo(): void {
    trashOffer.release();
  },

  undoTrash(): void {
    if (trashOffer.offered) memos.restore(trashOffer.offered.memoId);
  },

  // ゴミ箱に入れずに、取り消しも出さずに、完全に削除する。空にしたカード(取り消して空のカードに戻す意味がないため。画像を外して空にしたカードは trashEmptied)と、
  // ゴミ箱の「完全に削除」(画面で確かめてから呼ぶ)で使う
  // 空のメモなら、消すと決めたことを先に残す(閉じるときに始めた削除は、画面がなくなるまでに終わらないことが多いため)
  deleteForever(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    const { body, images, updatedAt } = all[i];
    if (isEmptyMemo(body, images.length)) {
      const text = editingFields(id).has("body") ? { text: body } : {};
      void keepUnsaved({ store: "memos", id, updatedAt, leftEmpty: true, ...text });
    }
    forget(id);
    updateEditsLock();
    deleteNow(id);
  },

  // サーバから受け取った変更(端末には保存済み)を一覧に出し、ほかのタブにも知らせる(変更がなければ知らせない。初めて受け取り終えたときだけは、変更がなくても知らせる)。
  // 続きのページがある(more)間は、一覧にないメモを出さずに取っておき、最後のページの後に1度に出す。変わった順(初めての受け取りでは、
  // 古い順)に届くため、届くたびに出すと、上のカードが何度も替わり、一番新しいメモが出るのも遅くなる。
  // もう一覧にあるメモの変更は、すぐ出す(端末より古いまま出しておくと、その上で直したときに、ほかの端末の変更を戻してしまうため)
  async applyReceived(changes: AppliedChanges, more: boolean): Promise<void> {
    if (!more && unshown.length === 0) otherTabs.received(changes);
    else {
      const listed = new Set(all.map(({ id }) => id));
      const saved = changes.saved.filter(({ id }) => listed.has(id));
      unshown.push(...changes.saved.filter(({ id }) => !listed.has(id)).map(({ id }) => id));
      memos.applyOutsideChanges({ saved, deleted: changes.deleted });
      // ほかのタブには、ページごとに全部知らせる(終わる前にこのタブが閉じられても、ほかのタブには出るように)
      otherTabs.notify({ saved: changes.saved.map(({ id }) => id), deleted: changes.deleted });
      if (!more) await memos.showUnshown();
    }
    if (more || received) return;
    // ほかのタブが受け取ったメモも、出し終えてから(一覧に足りないのに、メモがないと伝えないように)
    otherTabs.afterShowing(() => (received = true));
    // 受け取り終えたことが、変更がなくても、ほかのタブに伝わるように(checkReceived)
    otherTabs.notifyEvenIfEmpty({ saved: [], deleted: [] });
  },

  // 取っておいたメモを一覧に出す。受け取りが途中で切れたときにも呼ぶ(次は続きから受け取り、もう届かないため)。
  // 端末から読めなければ失敗し、次に呼んだときに出す
  async showUnshown(): Promise<void> {
    // ふつうの受け取りの終わりにも呼ばれるため、出すものがなければ、ほかのタブからの知らせを出し終えるのを待たない
    if (unshown.length === 0) return;
    await otherTabs.show({ saved: unshown, deleted: [] });
    unshown = [];
    void checkReceived();
  },

  // ほかのタブからの知らせ(端末から読み直した行)と、サーバから受け取った変更(applyReceived から)を一覧に出す。ほかのタブには知らせない。IndexedDB へは受け取った処理(sync.ts)か変更したタブが保存するため、
  // ここでは保存も送信待ちへの積み込みもしない
  applyOutsideChanges({ saved, deleted }: AppliedChanges): void {
    if (saved.length === 0 && deleted.length === 0) return;
    // 初めての受け取りでは数千件が一度に届くため、1件ごとに一覧を探さず、ID で引けるものに変更をまとめてから、一覧を1回だけ置き換える
    const next = new Map(all.map((memo) => [memo.id, memo]));
    const wasEmpty = emptyWithoutRemoved();
    for (const id of deleted) {
      dropPending(id);
      next.delete(id);
      gone.add(id);
    }
    updateEditsLock();
    for (const memo of saved) {
      if (gone.has(memo.id)) continue;
      // 手元で変えて、まだ端末に書き込み終えていない項目(保存を待っている・書き込んでいる最中)と、本文が長すぎる間の本文は、
      // 手元の値を残す。手元の変更が後から送られて勝つ(長すぎる間は、短くしてから送られる)。ほかの項目は受け取ったものにする
      // (保存は変えた項目だけを送るため、ほかの項目を古いまま画面に残すと、送った後も画面だけ古い値になる)。
      // 長すぎる間に戻す本文は、受け取った本文にする(端末に保存されているのは、受け取った本文のため)。
      // ただし、長くなる前の本文を、まだ書き込み終えていない(SAVE_DELAY_MS の待ちの間・書き込んでいる最中)なら、その本文のままにする
      // (ほかの本文の編集と同じく、手元の編集が後から送られて勝つため)
      const local = next.get(memo.id);
      const held = heldBodies.get(memo.id);
      if (held !== undefined && !editingFields(memo.id).has("body"))
        heldBodies.set(memo.id, memo.body);
      const kept = keptFields(memo.id);
      const replaced = held !== memo.body || memo.trashedAt !== null;
      const givesWay = held !== undefined && replaced && reopenedBodies.has(memo.id);
      if (givesWay) kept.delete("body");
      // 本文の欄を選んで手を止めている間は、届いた本文を取っておき、離れたときに出す(blurBody。離れてから出すまでに届いたものも)
      if (local && !kept.has("body") && (memo.id === focusedBody || deferredBodies.has(memo.id))) {
        if (memo.body === local.body) deferredBodies.delete(memo.id);
        else deferredBodies.set(memo.id, memo.body);
        kept.add("body");
      }
      const shown = local ? { ...memo, ...pickFields(local, kept) } : memo;
      next.set(memo.id, shown);
      // 取り消しを出している間に、ほかでゴミ箱から戻された。もう取り消すものがないため、取り消しの表示を消す
      if (shown.trashedAt === null) endTrashOffer(memo.id);
    }
    all = newestFirst(next.values());
    forgetLostImages();
    // ほかで本文・残りの画像を消されて、外した画像だけが中身になった。隠したままだと、選んでいない空のカードが残るため、画像をまた出す
    if (!wasEmpty && emptyWithoutRemoved()) removed.clear();
    commitExpired();
    // ほかでゴミ箱に入れられた
    if (removed.memoId !== null && findById(all, removed.memoId)?.trashedAt != null) endRemoval();
    arrivals++;
  },
};
