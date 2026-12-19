import { MEMO_FIELDS, pickFields, type MemoField } from "#shared/api";
import { deleteMemo, getAllMemos, putImage, putMemo, type AppliedChanges } from "#shared/db";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { categoryOf, isTooLong, type Memo } from "#shared/memo";
import { putById, removeById } from "../by-id";
import type { ResizedImage } from "../images/resize";
import { connectOtherTabs } from "../sync/other-tabs";

// 編集は入力のたびに保存せず、この時間だけ間を置いてまとめて保存する
const SAVE_DELAY_MS = 500;
// ゴミ箱に入れた直後は、この時間だけ取り消しを出す。ゴミ箱に入れるのはふつうの編集なのですぐ保存し、
// 取り消すときは、ゴミ箱から戻す編集を送る
const UNDO_TRASH_MS = 5_000;

// このタブのメモ。ゴミ箱の中のものも含め、書いた時刻の新しい順に持つ
const all = $state<Memo[]>([]);
// 全てのメモ(ゴミ箱の外)と、ゴミ箱(入れた時刻の新しい順)
const list = $derived(all.filter((memo) => memo.trashedAt === null));
const trashed = $derived(
  all
    .filter((memo): memo is Memo & { trashedAt: number } => memo.trashedAt !== null)
    .sort((a, b) => b.trashedAt - a.trashedAt),
);
// 端末の保存から読み終えたか(読み終えるまでは、メモがないとは言えない)
let loaded = $state(false);
const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>();
// 手元で変えて、まだ保存していない項目(メモの ID ごと)。保存では、この項目だけを端末に書く(putMemo)
const unsaved = new Map<string, Set<MemoField>>();
// 端末に書き込んでいる最中の項目(メモの ID ごとに、書き込み終えていない保存の項目を合わせたもの。最後に始めた保存で置き換える)。
// 書き込む前に始まった受け取りは、この保存より前の値を持つため、書き込み終えるまでは、まだ保存していない項目と同じく、その項目を上書きさせない(applyRemote)
const writing = new Map<string, ReadonlySet<MemoField>>();
// 本文が長すぎる間(サーバが受け付けないため、保存しない)、最後に保存できた本文(メモの ID ごと)。
// 画面の一覧には打った長い本文を出し、端末へは、本文だけここに戻して保存する。短くしたら外す
const heldBodies = new Map<string, string>();
// 取り消しを出している、ゴミ箱に入れたメモのID(一度に1つだけ)
let justTrashed = $state<string | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | undefined;

// 保存を待っている・書き込んでいる最中の編集があるタブが、共有で持つロック(Web Locks。タブ同士で共有される)。
// サインアウトは、送れていないものを数える前に、これを排他で取って、全てのタブの編集が端末に書き終わるのを待つ(savedInAllTabs)。
// 待たないと、ほかのタブで保存を待っている編集は送信待ちにまだなく、確かめずに消してしまう。
// 知らせ(BroadcastChannel)で保存を頼んで返事を待つのでは、タブがいくつあるか分からず、時間で区切るしかないため、ロックにする
// (ロックはタブを閉じれば外れ、保存を待つのは長くても間を置く時間(0.5秒)と書き込みの間だけ)
const EDITS_LOCK = "meep-unsaved-edits";
let releaseEditsLock: (() => void) | undefined;

// ほかのタブとの知らせ(other-tabs.ts)
const otherTabs = connectOtherTabs<Memo>("meep-memos", (changes) => memos.applyRemote(changes));

// 変えた項目(fields)を端末に保存し、書いた行を、ほかのタブにも知らせる(受け取った変更を、手元の古い値で戻さないように)。
// 書けなかったら、その項目をまだ保存していないことに戻し、次の保存で一緒に書く(保存は変えた項目だけを書くため、
// 戻さないと、次にほかの項目を保存できたときに失敗の知らせだけが消え、書けなかった内容は読み込み直すと失われる)
function storeMemo(memo: Memo, fields: Iterable<MemoField>): void {
  const stored = [...fields];
  const inFlight = new Set([...(writing.get(memo.id) ?? []), ...stored]);
  writing.set(memo.id, inFlight);
  updateEditsLock();
  void putMemo(memo, stored).then((row) => {
    if (writing.get(memo.id) === inFlight) writing.delete(memo.id);
    updateEditsLock();
    if (row) otherTabs.notify({ saved: [row], deleted: [] });
    else if (indexOf(memo.id) !== -1) markChanged(memo.id, ...stored);
  });
}

// 保存を待っている・書き込んでいる最中の編集があれば、ロック(EDITS_LOCK)を持ち、なくなれば外す
function updateEditsLock(): void {
  const busy = pendingSaves.size > 0 || writing.size > 0;
  if (busy && !releaseEditsLock) {
    const released = new Promise<void>((resolve) => (releaseEditsLock = resolve));
    void navigator.locks.request(EDITS_LOCK, { mode: "shared" }, () => released);
  } else if (!busy && releaseEditsLock) {
    releaseEditsLock();
    releaseEditsLock = undefined;
  }
}

// 手元で項目を変えた(次の保存で書く)
function markChanged(id: string, ...fields: MemoField[]): void {
  unsaved.set(id, new Set([...(unsaved.get(id) ?? []), ...fields]));
}

// 受け取った変更より、手元の値を残す項目(まだ保存していない・書き込んでいる最中の項目と、本文が長すぎる間の本文)
function keptFields(id: string): Set<MemoField> {
  return new Set([
    ...(unsaved.get(id) ?? []),
    ...(writing.get(id) ?? []),
    ...(heldBodies.has(id) ? (["body"] as const) : []),
  ]);
}

// 付けた画像(縮めたもの)に ID を振って端末に残し、送信待ちに積む。返すのはメモに持たせる形
function storeImage({ large, thumb, width, height, type }: ResizedImage): MemoImage {
  const id = crypto.randomUUID();
  putImage(id, { large, thumb });
  return { id, width, height, type };
}

// 書いた時刻の新しい順に並べる
function sortList(): void {
  all.sort((a, b) => b.createdAt - a.createdAt);
}

function indexOf(id: string): number {
  return all.findIndex((memo) => memo.id === id);
}

function saveNow(id: string): void {
  const i = indexOf(id);
  const fields = unsaved.get(id);
  unsaved.delete(id);
  if (i === -1 || !fields) return;
  // $state のプロキシのままでは IndexedDB に保存できず、ほかのタブにも送れないため、素のオブジェクトにする
  const memo = $state.snapshot(all[i]);
  const held = heldBodies.get(id);
  storeMemo(held === undefined ? memo : { ...memo, body: held }, fields);
}

function saveLater(id: string): void {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.set(
    id,
    setTimeout(() => {
      pendingSaves.delete(id);
      saveNow(id);
      updateEditsLock();
    }, SAVE_DELAY_MS),
  );
  updateEditsLock();
}

// ロックは外さない(すぐ保存するときは、外してから持ち直す間に、サインアウトに数えられずに消されないように)。
// 保存しないときは、呼んだ側で外す
function cancelSave(id: string): void {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.delete(id);
}

// 端末から消し、送信待ちに積み、ほかのタブにも知らせる
function deleteNow(id: string): void {
  deleteMemo(id);
  otherTabs.notify({ saved: [], deleted: [id] });
}

// 取り消しの表示を消す(時間切れ・取り消した・戻した・ほかで削除された・ほかで戻されたとき)
function clearUndo(): void {
  clearTimeout(undoTimer);
  justTrashed = null;
}

// ゴミ箱に入れた時刻を変えて、すぐ保存する。保存を待っている編集も、ここで一緒に保存する
// 本文が長すぎる間なら、打った長い本文は捨て、最後に保存できた本文に戻す(ゴミ箱で、保存した本文と違うものを出さないように)
function setTrashedAt(i: number, trashedAt: number | null): void {
  const { id } = all[i];
  cancelSave(id);
  const held = heldBodies.get(id);
  heldBodies.delete(id);
  all[i] = { ...all[i], ...(held !== undefined && { body: held }), trashedAt };
  markChanged(id, "trashedAt");
  saveNow(id);
}

// 添付した画像を変えて、すぐ保存する。保存を待っている編集も、ここで一緒に保存する
function setImages(i: number, images: MemoImage[]): void {
  const { id } = all[i];
  cancelSave(id);
  all[i] = { ...all[i], images, updatedAt: Date.now() };
  markChanged(id, "images", "updatedAt");
  saveNow(id);
}

// 画面を離れる前に、間を置いている保存を済ませる
function flushPending(): void {
  for (const [id, timer] of pendingSaves) {
    clearTimeout(timer);
    saveNow(id);
  }
  pendingSaves.clear();
  updateEditsLock();
}

addEventListener("pagehide", flushPending);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushPending();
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

  // 端末の保存から読み終えたか。メモがないときの表示を、読み込みの間に出さないために使う
  get loaded(): boolean {
    return loaded;
  },

  // 全てのタブで、保存を待っている編集を端末に書き終える(送信待ちに積み終える)まで待つ。このタブの分は、待たずにその場で保存する。
  // サインアウトが、送れていないものを数える前に使う(sign-out.ts)
  async savedInAllTabs(): Promise<void> {
    flushPending();
    await navigator.locks.request(EDITS_LOCK, { mode: "exclusive" }, () => undefined);
  },

  // IndexedDB から読み込んで一覧に足す。読み込みの前に追加されたメモは残す
  async load(): Promise<void> {
    const stored = await getAllMemos();
    const known = new Set(all.map((memo) => memo.id));
    all.push(...stored.filter((memo) => !known.has(memo.id)));
    sortList();
    loaded = true;
  },

  // 書く。カテゴリを渡すと、そのカテゴリに入れる(省くと未分類)。画像(縮めたもの)を渡すと、付けた順に付ける
  add(body: string, categoryId: string | null = null, images: readonly ResizedImage[] = []): Memo {
    const now = Date.now();
    const memo: Memo = {
      id: crypto.randomUUID(),
      body,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      categoryId,
      images: images.map(storeImage),
    };
    all.unshift(memo);
    storeMemo(memo, MEMO_FIELDS);
    return memo;
  },

  // 本文が長すぎる(サーバが受け付けない)間は、画面にだけ出して保存しない(書く欄で追加できないのと同じ)。
  // その前に待っていた保存は、長くなる前の本文で済ませる。短くしたら、ふつうに保存する
  update(id: string, patch: { body?: string }): void {
    const i = indexOf(id);
    if (i === -1) return;
    if (patch.body !== undefined && isTooLong(patch.body)) {
      if (!heldBodies.has(id)) heldBodies.set(id, all[i].body);
      all[i] = { ...all[i], body: patch.body };
      return;
    }
    heldBodies.delete(id);
    all[i] = { ...all[i], ...patch, updatedAt: Date.now() };
    markChanged(id, "body", "updatedAt");
    saveLater(id);
  },

  // 画像(縮めたもの)を後ろに付け足し、すぐ保存する(画像はもう端末に残して送信待ちに積んだため、メモもすぐ残す)。
  // 上限の枚数を超える分は付けない(サーバが受け付けず、送れなくなるため。ふつうは画面が先に止める)
  addImages(id: string, images: readonly ResizedImage[]): void {
    const i = indexOf(id);
    if (i === -1) return;
    const room = MAX_IMAGES - all[i].images.length;
    if (images.length === 0 || room <= 0) return;
    setImages(i, [...all[i].images, ...images.slice(0, room).map(storeImage)]);
  },

  // 画像を1枚外し、すぐ保存する。外した画像は、端末からはすぐ、サーバからは毎日の定期処理で消える
  removeImage(id: string, imageId: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    const images = all[i].images.filter((image) => image.id !== imageId);
    if (images.length === all[i].images.length) return;
    setImages(i, images);
  },

  // 取り消しを出している、ゴミ箱に入れたメモのID(取り消しの表示に使う)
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
  moveCategoryToTrash(categoryId: string, existing: ReadonlySet<string>): void {
    const now = Date.now();
    const isIn = (memo: Memo) => categoryOf(memo, existing) === categoryId;
    for (const [i, memo] of all.entries())
      if (isIn(memo) && memo.trashedAt === null) setTrashedAt(i, now);
    const undoable = justTrashed === null ? undefined : all[indexOf(justTrashed)];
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

  // 直前にゴミ箱に入れたメモを戻す
  undoTrash(): void {
    if (justTrashed) memos.restore(justTrashed);
  },

  // ゴミ箱に入れずに、取り消しも出さずに、完全に削除する。空にしたカード(取り消して空のカードに戻す意味がないため)と、
  // ゴミ箱の「完全に削除」(画面で確かめてから呼ぶ)で使う
  deleteForever(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    if (justTrashed === id) clearUndo();
    all.splice(i, 1);
    cancelSave(id);
    unsaved.delete(id);
    updateEditsLock();
    deleteNow(id);
  },

  // サーバから受け取った変更(端末には保存済み)を一覧に出し、ほかのタブにも知らせる(変更がなければ知らせない)
  applyReceived(changes: AppliedChanges): void {
    otherTabs.received(changes);
  },

  // ほかのタブからの知らせと、サーバから受け取った変更(applyReceived から)を一覧に出す。ほかのタブには知らせない。IndexedDB へは受け取った処理(sync.ts)か変更したタブが保存するため、
  // ここでは保存も送信待ちへの積み込みもしない
  applyRemote({ saved, deleted }: AppliedChanges): void {
    for (const id of deleted) {
      // 取り消しを出している間に、ほかで削除された。もう戻せないため、取り消しの表示を消す
      if (justTrashed === id) clearUndo();
      cancelSave(id);
      unsaved.delete(id);
      heldBodies.delete(id);
      removeById(all, id);
    }
    updateEditsLock();
    for (const memo of saved) {
      // 手元で変えて、まだ端末に書き込み終えていない項目(保存を待っている・書き込んでいる最中)と、本文が長すぎる間の本文は、
      // 手元の値を残す。手元の変更が後から送られて勝つ(長すぎる間は、短くしてから送られる)。ほかの項目は受け取ったものにする
      // (保存は変えた項目だけを送るため、ほかの項目を古いまま画面に残すと、送った後も画面だけ古い値になる)。
      // 長すぎる間に戻す本文は、受け取った本文にする(端末に保存されているのは、受け取った本文のため)
      const local = all[indexOf(memo.id)];
      if (heldBodies.has(memo.id)) heldBodies.set(memo.id, memo.body);
      const next = local ? { ...memo, ...pickFields(local, keptFields(memo.id)) } : memo;
      putById(all, next);
      // 取り消しを出している間に、ほかでゴミ箱から戻された。もう取り消すものがないため、取り消しの表示を消す
      if (justTrashed === memo.id && next.trashedAt === null) clearUndo();
    }
    if (saved.length > 0) sortList();
  },
};
