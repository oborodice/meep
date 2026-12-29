import { MEMO_FIELDS, pickFields, type MemoField } from "#shared/api";
import {
  deleteMemo,
  forgetLeftEmpty,
  getAllMemos,
  getMemosByIds,
  hasReceived,
  isClosed,
  keepUnsaved,
  putImage,
  putMemo,
  takeUpUnsaved,
  type AppliedChanges,
} from "#shared/db";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { SECOND_MS } from "#shared/time";
import { SvelteMap } from "svelte/reactivity";
import { categoryOf, isEmptyMemo, isTooLong, type Memo } from "#shared/memo";
import { addMissing, findById, indexById } from "../by-id";
import type { ResizedImage } from "../images/resize";
import { connectOtherTabs } from "../sync/other-tabs";
import { PAUSE_MS } from "./edit-history.svelte";
import { cardsInUse, holdCard } from "../storage/card-locks";
import { setEditing, setWriteFailed, waitForEditsInAllTabs } from "../storage/edit-locks";
import { cancelRetry, RETRY_DELAY_MS, writeWithRetry } from "../storage/retry-write";
import { takeUpJustTyped } from "../storage/take-up-just-typed";

// 編集は入力のたびに保存せず、手が止まるまで間を置いてまとめて保存する
export const SAVE_DELAY_MS = PAUSE_MS;
// 手が止まらなくても、打ち始めてからこれだけたてば保存する。ブラウザが落ちて失う文字を、この間に打った分までにするため。
// 短くするほど失う分は減るが、保存のたびに本文を丸ごと送るため、選んだ値
export const MAX_SAVE_WAIT_MS = 3 * SECOND_MS;
// ゴミ箱に入れた直後は、この時間だけ取り消しを出す。ゴミ箱に入れるのはふつうの編集なのですぐ保存し、
// 取り消すときは、ゴミ箱から戻す編集を送る
export const UNDO_TRASH_MS = 5_000;

// このタブのメモ。ゴミ箱の中のものも含め、書いた時刻の新しい順に持つ。
// $state.raw にし、変えるときは配列ごと置き換える($state のプロキシ越しでは、一覧をたどるのが何倍も遅く、数千件をまとめて変えると画面が止まるため)
let all = $state.raw<readonly Memo[]>([]);
const list = $derived(all.filter((memo) => memo.trashedAt === null));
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
// 画面の一覧には打った長い本文を出し、端末へは、本文だけここに戻して保存する。短くしたら外す
const heldBodies = new Map<string, string>();
// 本文の欄を選んでいるメモの ID と、選んでいる間に外から届いた本文(まだ画面に出していないもの。メモの ID ごと)。
// 手を止めている間に替えると、カーソルが動き、変換も切れるため、欄から離れるまで出さない(focusBody・blurBody)。
// 届いたことは画面に伝える(カードが、取り消しの履歴を消すため)
let focusedBody: string | null = null;
const deferredBodies = new SvelteMap<string, string>();
// 付けた画像を端末に書き終えるまでの待ち(メモの ID ごと)。そのメモの保存は、これを待ってから書く
// (書けなかった画像を外してから保存し、中身がどこにもない画像をメモが指さないように)
const imageWrites = new Map<string, Promise<void>>();
// 端末に書けなかった画像の ID
const failedImages = new Set<string>();
// 端末に書けなかった画像(付けたときに渡したもの)を受け取る
type UnsavedImages = (images: readonly ResizedImage[]) => void;
// このタブで消した・ほかで消されたと分かったメモ。消す前に始まった受け取り・読み直しが届けても、一覧に戻さない
// (サーバでも消えたままで、同じ ID で戻ることはないため)。このタブで消せなかった間は外す(端末には残っているため)
const gone = new Set<string>();
let justTrashed = $state<string | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | undefined;

// 何ページにも分かれた受け取りの途中で、端末に書いて、まだ一覧に出していない、新しいメモの ID(applyReceived)
let unshown: string[] = [];

// ほかのタブとの知らせ(other-tabs.ts)
const otherTabs = connectOtherTabs<Memo>("meep-memos", getMemosByIds, (changes) => {
  memos.applyOutsideChanges(changes);
  void checkReceived();
});

// ほかのタブが受け取り終えていないかを、知らせが届くたびに、端末で確かめる。
// このタブに、まだ一覧に出していないメモがある間は、確かめない(一覧に足りないのに、メモがないと伝えないように。出し終えた後に、確かめ直す。showUnshown)。
// ほかのタブからの知らせがいくつも溜まっていると、後の知らせのメモが出るまでの一瞬だけ、先に受け取り終えたことになる
async function checkReceived(): Promise<void> {
  if (received || unshown.length > 0) return;
  try {
    if (await hasReceived("memos")) received = true;
  } catch (error) {
    // 端末の保存を譲った後等。次の知らせで確かめ直す
    console.error(error);
  }
}

// 変えた項目(fields)を端末に保存し、書き込み終えたら、ほかのタブにも知らせる。
// 書けなかったら、その項目をまだ保存していないことに戻し、少し置いて書き直す(保存は変えた項目だけを書くため、
// 戻さないと、書けなかった内容は読み込み直すと失われる。
// 書き直しを待たせるのは、端末に保存できなかった知らせを書き直せるまで出し、画面を離れるときの保存とサインアウトの待ちに、ほかの編集と同じく数えるため)。
// 端末に行がもうなければ、ほかで消されたメモとして一覧から外す(消す前に始まった読み直しで、画面に戻っていたため。
// 書き直しても書けず、サインアウトでも書けていないメモと数えられてしまう)
function storeMemo(memo: Memo, fields: Iterable<MemoField>): void {
  const stored = [...fields];
  const inFlight = new Set([...(writing.get(memo.id) ?? []), ...stored]);
  writing.set(memo.id, inFlight);
  updateEditsLock();
  // 画像を書き終えるのを待つ間に一覧から外れたら、書かない(ほかで消された・画像が全て書けず空になった新しいメモを、作り直さないように)
  const put = (): ReturnType<typeof putMemo> =>
    indexOf(memo.id) === -1
      ? Promise.resolve({ kind: "gone" })
      : putMemo(
          { ...memo, images: memo.images.filter((image) => !failedImages.has(image.id)) },
          stored,
        );
  const imagesWritten = imageWrites.get(memo.id);
  void (imagesWritten ? imagesWritten.then(put) : put()).then((result) => {
    if (writing.get(memo.id) === inFlight) writing.delete(memo.id);
    switch (result.kind) {
      case "gone":
        writing.delete(memo.id);
        forget(memo.id);
        break;
      case "written":
        otherTabs.notify({ saved: [result.memo.id], deleted: [] });
        // 書けなかった項目が、書き込んでいる間の別の保存に含まれず、まだ残っているかもしれないため、残りがなくなってから外す
        if (!changed.has(memo.id)) setWriteFailed(memo.id, false);
        break;
      case "failed":
        if (indexOf(memo.id) === -1) break;
        markChanged(memo.id, ...stored);
        setWriteFailed(memo.id, !isClosed());
        // 編集の保存を待っていれば、それが一緒に書く
        if (!isClosed() && !pendingSaves.has(memo.id)) saveLater(memo.id, RETRY_DELAY_MS);
        break;
    }
    // 書き直しを待たせてから外す(一度外すと、持ち直すまでに、サインアウトが排他で取れてしまう)
    updateEditsLock();
  });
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

// 付けた画像(縮めたもの)に ID を振って端末に残し、送信待ちに積む。返すのはメモ(memoId)に持たせる形。
// 書けなかった画像は、書き終えたときに画面のメモから外し、onUnsaved に渡す(付けた画面が、どの画像が付かなかったかを伝える)。
// 外して空になったら、onEmptied を呼ぶ
function storeImages(
  memoId: string,
  images: readonly ResizedImage[],
  onUnsaved?: UnsavedImages,
  onEmptied?: () => void,
): MemoImage[] {
  const stored = images.map(({ large, thumb, width, height, type }) => {
    const id = crypto.randomUUID();
    const written = putImage(id, { large, thumb }).then((ok) => {
      if (!ok) failedImages.add(id);
    });
    return { image: { id, width, height, type }, written };
  });
  const done = Promise.all([imageWrites.get(memoId), ...stored.map(({ written }) => written)]).then(
    () => {
      if (imageWrites.get(memoId) === done) imageWrites.delete(memoId);
      const unsaved = images.filter((_, j) => failedImages.has(stored[j].image.id));
      if (unsaved.length > 0) onUnsaved?.(unsaved);
      const i = indexOf(memoId);
      if (i === -1) return;
      const kept = all[i].images.filter((image) => !failedImages.has(image.id));
      if (kept.length === all[i].images.length) return;
      replaceAt(i, { ...all[i], images: kept });
      if (isEmptyMemo(all[i].body, kept.length)) onEmptied?.();
    },
  );
  imageWrites.set(memoId, done);
  return stored.map(({ image }) => image);
}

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

// 本文を、保存より先に残す(keepUnsaved)。保存が終われば消える
function keepBody({ id, body, updatedAt }: Memo): void {
  keepUnsaved({ store: "memos", id, text: body, updatedAt });
}

function saveNow(id: string): void {
  const i = indexOf(id);
  const fields = changed.get(id);
  changed.delete(id);
  if (i === -1 || !fields) return;
  const memo = { ...all[i], body: heldBodies.get(id) ?? all[i].body };
  if (fields.has("body")) keepBody(memo);
  storeMemo(memo, fields);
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
  saveNow(id);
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

// 取り消しの表示を消す(時間切れ・取り消した・戻した・ほかで削除された・ほかで戻されたとき)
function clearUndo(): void {
  clearTimeout(undoTimer);
  justTrashed = null;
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
  if (justTrashed === id) clearUndo();
  cancelSave(id);
  changed.delete(id);
  // 書けなかった編集の印も外す。ほかで消されたなら、完全な削除も書き直さなくてよい
  cancelRetry(id);
  heldBodies.delete(id);
  deferredBodies.delete(id);
}

// ゴミ箱に入れた時刻を変えて、すぐ保存する。保存を待っている編集も、ここで一緒に保存する
// 本文が長すぎる間なら、打った長い本文は捨て、最後に保存できた本文に戻す(ゴミ箱で、保存した本文と違うものを出さないように)
function setTrashedAt(i: number, trashedAt: number | null): void {
  const { id } = all[i];
  cancelSave(id);
  const held = heldBodies.get(id);
  heldBodies.delete(id);
  replaceAt(i, { ...all[i], ...(held !== undefined && { body: held }), trashedAt });
  markChanged(id, "trashedAt");
  saveNow(id);
}

// 添付した画像を変えて、すぐ保存する。保存を待っている編集も、ここで一緒に保存する
function setImages(i: number, images: MemoImage[]): void {
  const { id } = all[i];
  cancelSave(id);
  replaceAt(i, { ...all[i], images, updatedAt: Date.now() });
  markChanged(id, "images", "updatedAt");
  saveNow(id);
}

// 本文を消して空のメモにした保存だけを、待っているか(書き直しを待っている、ゴミ箱への移動等もあれば、すぐ保存する)
function justEmptied(id: string): boolean {
  const memo = findById(all, id);
  const others = [...(changed.get(id) ?? [])].some((field) => !BODY_FIELDS.includes(field));
  return memo !== undefined && isEmptyMemo(memo.body, memo.images.length) && !others;
}

// 間を置いている保存を、全て済ませる
function saveAllPending(): void {
  for (const id of pendingSaves.keys()) savePending(id);
}

// 画面がなくなる前に、間を置いている保存を済ませる。
// 空にしたメモは、空にしたことだけを残し、保存は待たせておく。閉じるときは、この後でカードが消し始め(deleteForever)、
// 保存を始めた後では、消すと決めたことを残す書き込みが間に合わないため
function leavePage(): void {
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
  // 返すのは、書けずに書き直しを待っているメモ・カテゴリ・書きかけの ID(全てのタブの分。なければ空)
  saveAllTabs(): Promise<string[]> {
    saveAllPending();
    return waitForEditsInAllTabs();
  },

  // IndexedDB から読み込んで一覧に足す。読み込みの前に追加されたメモは残す
  async load(): Promise<void> {
    const takenUp = await takeUpJustTyped("memos");
    // 受け取り終えたかを先に読む(間にほかのタブが受け取り終えても、足りない一覧で、メモがないと伝えないように)
    const [receivedBefore, stored] = await Promise.all([hasReceived("memos"), getAllMemos()]);
    // 今の一覧は、読み終えてから写す(読んでいる間に書いたメモを落とさないように)
    const merged = [...all];
    addMissing(merged, stored);
    all = newestFirst(merged);
    if (receivedBefore) received = true;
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
  // id は、書きかけから追加するときに、その ID を渡す(端末の書きかけが、メモを書くのと同時に消える。shared/db.ts の putMemo)
  add(
    body: string,
    categoryId: string | null = null,
    images: readonly ResizedImage[] = [],
    { onUnsaved, id = crypto.randomUUID() }: { onUnsaved?: UnsavedImages; id?: string } = {},
  ): Memo {
    const now = Date.now();
    const memo: Memo = {
      id,
      body,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      categoryId,
      // 空になったら(画像だけのメモ)、保存せずに一覧から外す(書く欄が空のメモを追加しないのと同じ)。
      // 端末に書きかけとして残っていた画像は、消さない(次に読み込んだときに、書く欄に戻る)
      images: storeImages(id, images, onUnsaved, () => {
        forget(id);
        updateEditsLock();
      }),
    };
    all = [memo, ...all];
    storeMemo(memo, MEMO_FIELDS);
    return memo;
  },

  // 本文が長すぎる(サーバが受け付けない)間は、画面にだけ出して保存しない(書く欄で追加できないのと同じ)。
  // その前に待っていた保存は、長くなる前の本文で済ませる。短くしたら、ふつうに保存する
  updateBody(id: string, body: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    // 届いていた本文は、打った本文で上書きする(入力中に届いたときと同じく、打った本文が後から送られて勝つ)
    deferredBodies.delete(id);
    if (isTooLong(body)) {
      if (!heldBodies.has(id)) {
        heldBodies.set(id, all[i].body);
        // 空にして離れた印(leftEmpty)が前の画面から残っていれば、外す(保存しない長い本文を、メモごと消さないように)。
        // 打って保存を待っている本文があれば、もう替わっている。画面の本文は残さない(届いてまだ出していない新しい本文を、戻さないように)
        if (!editingFields(id).has("body")) void forgetLeftEmpty(id);
      }
      replaceAt(i, { ...all[i], body });
      return;
    }
    heldBodies.delete(id);
    replaceAt(i, { ...all[i], body, updatedAt: Date.now() });
    markChanged(id, ...BODY_FIELDS);
    // 打ち始めにも残す(離れるときに残すのが間に合うように。keepUnsaved)
    if (!pendingSaves.has(id)) keepBody(all[i]);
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
    if (deferredBodies.has(id)) queueMicrotask(() => showDeferredBody(id));
  },

  // 本文の欄を選んでいる間に届いて、まだ出していない本文(なければ undefined)
  arrivedBody(id: string): string | undefined {
    return deferredBodies.get(id);
  },

  // メモに今付いている画像の枚数(ないメモは 0)。カードに渡したメモは、画面を書き換えるまで古いため、付けられる残りはこれで数える
  imageCount(id: string): number {
    return findById(all, id)?.images.length ?? 0;
  },

  // 画像(縮めたもの)を後ろに付け足し、すぐ保存する(画像を端末に書き終えたら、メモもすぐ残す)。
  // 上限の枚数を超える分は付けず(サーバが受け付けず、送れなくなるため)、その枚数を返す。画面が先に止めるが、
  // 縮めている間に、ほかの端末やタブで画像が付くこともある。端末に書けなかった画像は onUnsaved に渡す。
  // そのため空になったら、onEmptied を呼ぶ(付けたカードから離れた後なら、カードが消す)
  addImages(
    id: string,
    images: readonly ResizedImage[],
    onUnsaved?: UnsavedImages,
    onEmptied?: () => void,
  ): number {
    const i = indexOf(id);
    if (i === -1) return 0;
    const attached = images.slice(0, Math.max(0, MAX_IMAGES - all[i].images.length));
    if (attached.length > 0)
      setImages(i, [...all[i].images, ...storeImages(id, attached, onUnsaved, onEmptied)]);
    return images.length - attached.length;
  },

  // 画像を1枚外し、すぐ保存する。外した画像は、端末からはすぐ、サーバからは毎日の定期処理で消える
  removeImage(id: string, imageId: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    const images = all[i].images.filter((image) => image.id !== imageId);
    if (images.length === all[i].images.length) return;
    setImages(i, images);
  },

  // 取り消しを出している、ゴミ箱に入れたメモのID(一度に1つだけ。取り消しの表示に使う)
  get justTrashed(): string | null {
    return justTrashed;
  },

  // ゴミ箱に入れてすぐ保存し、少しの間だけ取り消しを出す(取り消せるのは直前の1つだけ)。
  // 直した時刻は変えない(本文を直したわけではないため)
  moveToTrash(id: string): void {
    const i = indexOf(id);
    if (i === -1 || all[i].trashedAt !== null) return;
    setTrashedAt(i, Date.now());
    clearUndo();
    justTrashed = id;
    undoTimer = setTimeout(clearUndo, UNDO_TRASH_MS);
  },

  // カテゴリを消すときに、中のメモ(ゴミ箱の外)をまとめてゴミ箱に入れ、すぐ保存する。取り消しは出さない
  // (カテゴリの削除は、確かめてから行うため)。入っているカテゴリは書き換えない(消したカテゴリは生き返らないため、
  // ゴミ箱から戻すと未分類として出る)。もうゴミ箱にあるメモは触らない。
  // 直前にゴミ箱に入れたメモがこのカテゴリのものなら、その取り消しの表示も消す(押すと、消したカテゴリではなく未分類に戻り、分かりにくいため)
  // existing は、今あるカテゴリの ID(消すカテゴリも含む)
  trashMemosIn(categoryId: string, existing: ReadonlySet<string>): void {
    const now = Date.now();
    const isIn = (memo: Memo) => categoryOf(memo, existing) === categoryId;
    for (const [i, memo] of all.entries())
      if (isIn(memo) && memo.trashedAt === null) setTrashedAt(i, now);
    const undoable = justTrashed === null ? undefined : findById(all, justTrashed);
    if (undoable && isIn(undoable)) clearUndo();
  },

  // ゴミ箱から戻して、すぐ保存する(元の位置は、書いた時刻で決まる)
  restore(id: string): void {
    const i = indexOf(id);
    if (i === -1 || all[i].trashedAt === null) return;
    setTrashedAt(i, null);
    if (justTrashed === id) clearUndo();
  },

  // 取り消しの表示を、消えるまでの時間を止めて出したままにする(「元に戻す」を選んでいる・マウスを乗せている間。
  // 読んでいる・押そうとしている途中で消えないように)
  holdUndo(): void {
    clearTimeout(undoTimer);
  },

  // 止めていた取り消しの表示を、初めから数え直して消す(離れた後も、少しの間は押せるように)
  releaseUndo(): void {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(clearUndo, UNDO_TRASH_MS);
  },

  undoTrash(): void {
    if (justTrashed) memos.restore(justTrashed);
  },

  // ゴミ箱に入れずに、取り消しも出さずに、完全に削除する。空にしたカード(取り消して空のカードに戻す意味がないため)と、
  // ゴミ箱の「完全に削除」(画面で確かめてから呼ぶ)で使う
  // 空のメモなら、消すと決めたことを先に残す(閉じるときに始めた削除は、画面がなくなるまでに終わらないことが多いため)
  deleteForever(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    const { body, images, updatedAt } = all[i];
    if (isEmptyMemo(body, images.length)) {
      const text = editingFields(id).has("body") ? { text: body } : {};
      keepUnsaved({ store: "memos", id, updatedAt, leftEmpty: true, ...text });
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
    received = true;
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
      if (heldBodies.has(memo.id) && !editingFields(memo.id).has("body"))
        heldBodies.set(memo.id, memo.body);
      const kept = keptFields(memo.id);
      // 本文の欄を選んで手を止めている間は、届いた本文を取っておき、離れたときに出す(blurBody。離れてから出すまでに届いたものも)
      if (local && !kept.has("body") && (memo.id === focusedBody || deferredBodies.has(memo.id))) {
        if (memo.body === local.body) deferredBodies.delete(memo.id);
        else deferredBodies.set(memo.id, memo.body);
        kept.add("body");
      }
      const shown = local ? { ...memo, ...pickFields(local, kept) } : memo;
      next.set(memo.id, shown);
      // 取り消しを出している間に、ほかでゴミ箱から戻された。もう取り消すものがないため、取り消しの表示を消す
      if (justTrashed === memo.id && shown.trashedAt === null) clearUndo();
    }
    all = newestFirst(next.values());
    arrivals++;
  },
};
