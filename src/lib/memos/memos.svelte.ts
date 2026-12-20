import { MEMO_FIELDS, pickFields, type MemoField } from "#shared/api";
import {
  deleteMemo,
  getAllMemos,
  getMemosByIds,
  onYielded,
  putImage,
  putMemo,
  type AppliedChanges,
} from "#shared/db";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { categoryOf, isTooLong, type Memo } from "#shared/memo";
import { putById, removeById } from "../by-id";
import type { ResizedImage } from "../images/resize";
import { connectOtherTabs } from "../sync/other-tabs";

// 編集は入力のたびに保存せず、この時間だけ間を置いてまとめて保存する
const SAVE_DELAY_MS = 500;
// 書けなかった保存は、この時間を置いて書き直す。容量の不足等が続く間、失敗の記録と知らせを、頻繁に繰り返さないように
const RETRY_DELAY_MS = 5_000;
// サインアウトが、編集を書き終えるのを待つ長さ。過ぎても書けていないメモがあれば、待つのをやめて伝える(savedInAllTabs)
const SIGN_OUT_WAIT_MS = 10_000;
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

// 保存を待っている・書き込んでいる最中の編集があるタブが、共有で持つロック。サインアウトは排他で取り、
// 全てのタブの編集が送信待ちに積まれるのを待つ(savedInAllTabs)。知らせで頼んで返事を待つのでは、
// タブがいくつあるか分からず、時間で区切るしかないため、ロックにする
const EDITS_LOCK = "meep-unsaved-edits";
let releaseEditsLock: (() => void) | undefined;
// 書けずに書き直しを待っている編集があるメモが、メモごとに共有で持つロック(名前の後ろにメモの ID を付ける)。
// サインアウトが待ちきれないときに、全てのタブの分を数えるため(ロックは、どのタブが持っているものも一覧で読める)
const UNWRITTEN_LOCK = "meep-unwritten-edit:";
const releaseUnwritten = new Map<string, () => void>();
// 端末のデータベースを新しい版・サインアウトに譲ったか。譲った後の書き込みは全て失敗するため、書き直さない
// (書き直し続けると、ロックを持ったままになり、ほかのタブのサインアウトが待ち続ける)
let yielded = false;
onYielded(() => (yielded = true));

// ほかのタブとの知らせ(other-tabs.ts)
const otherTabs = connectOtherTabs<Memo>("meep-memos", getMemosByIds, (changes) =>
  memos.applyRemote(changes),
);

// 変えた項目(fields)を端末に保存し、書き込み終えたら、ほかのタブにも知らせる。
// 書けなかったら、その項目をまだ保存していないことに戻し、少し置いて書き直す(保存は変えた項目だけを書くため、
// 戻さないと、次にほかの項目を保存できたときに失敗の知らせだけが消え、書けなかった内容は読み込み直すと失われる。
// 書き直しを待たせるのは、画面を離れるときの保存とサインアウトの待ちに、ほかの編集と同じく数えるため)。
// 端末に行がもうなければ、ほかで消されたメモとして一覧から外す(消す前に始まった読み直しで、画面に戻っていたため。
// 書き直しても書けず、サインアウトでも書けていないメモと数えられてしまう)
function storeMemo(memo: Memo, fields: Iterable<MemoField>): void {
  const stored = [...fields];
  const inFlight = new Set([...(writing.get(memo.id) ?? []), ...stored]);
  writing.set(memo.id, inFlight);
  updateEditsLock();
  void putMemo(memo, stored).then((row) => {
    if (writing.get(memo.id) === inFlight) writing.delete(memo.id);
    if (row === null) {
      writing.delete(memo.id);
      forget(memo.id);
    } else if (row) {
      otherTabs.notify({ saved: [row.id], deleted: [] });
      // 書けなかった項目が、書き込んでいる間の別の保存に含まれず、まだ残っているかもしれないため、残りがなくなってから外す
      if (!unsaved.has(memo.id)) setUnwritten(memo.id, false);
    } else if (indexOf(memo.id) !== -1) {
      markChanged(memo.id, ...stored);
      setUnwritten(memo.id, !yielded);
      // 編集の保存を待っていれば、それが一緒に書く
      if (!yielded && !pendingSaves.has(memo.id)) saveLater(memo.id, RETRY_DELAY_MS);
    }
    // 書き直しを待たせてから外す(一度外すと、持ち直すまでに、サインアウトが排他で取れてしまう)
    updateEditsLock();
  });
}

// ロックを共有で取り、返した関数を呼ぶまで持つ
function holdSharedLock(name: string): () => void {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks.request(name, { mode: "shared" }, () => released);
  return release;
}

function updateEditsLock(): void {
  const busy = pendingSaves.size > 0 || writing.size > 0;
  if (busy && !releaseEditsLock) {
    releaseEditsLock = holdSharedLock(EDITS_LOCK);
  } else if (!busy && releaseEditsLock) {
    releaseEditsLock();
    releaseEditsLock = undefined;
  }
}

function setUnwritten(id: string, unwritten: boolean): void {
  const release = releaseUnwritten.get(id);
  if (unwritten && !release) {
    releaseUnwritten.set(id, holdSharedLock(UNWRITTEN_LOCK + id));
  } else if (!unwritten && release) {
    release();
    releaseUnwritten.delete(id);
  }
}

// 全てのタブで、書けずに書き直しを待っている編集があるメモの ID
async function unwrittenInAllTabs(): Promise<string[]> {
  const { held = [] } = await navigator.locks.query();
  const ids = held.flatMap(({ name }) =>
    name?.startsWith(UNWRITTEN_LOCK) ? [name.slice(UNWRITTEN_LOCK.length)] : [],
  );
  return [...new Set(ids)];
}

// 全てのタブの編集を書き終えるのを(編集のロックを排他で取れるまで)、ms だけ待つ。取れたら true
async function editsSavedWithin(ms: number): Promise<boolean> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), ms);
  try {
    await navigator.locks.request(
      EDITS_LOCK,
      { mode: "exclusive", signal: timeout.signal },
      () => undefined,
    );
    return true;
  } catch (error) {
    if (timeout.signal.aborted) return false;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// 手元で項目を変えた(次の保存で書く)
function markChanged(id: string, ...fields: MemoField[]): void {
  unsaved.set(id, new Set([...(unsaved.get(id) ?? []), ...fields]));
}

// 手元で変えて、まだ端末に書き込み終えていない項目(まだ保存していない・書き込んでいる最中の項目)
function editingFields(id: string): Set<MemoField> {
  return new Set([...(unsaved.get(id) ?? []), ...(writing.get(id) ?? [])]);
}

// 受け取った変更より、手元の値を残す項目(書き込み終えていない項目と、本文が長すぎる間の本文)
function keptFields(id: string): Set<MemoField> {
  return new Set([...editingFields(id), ...(heldBodies.has(id) ? (["body"] as const) : [])]);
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
  // $state のプロキシのままでは IndexedDB に保存できないため、素のオブジェクトにする
  const memo = $state.snapshot(all[i]);
  const held = heldBodies.get(id);
  storeMemo(held === undefined ? memo : { ...memo, body: held }, fields);
}

function saveLater(id: string, delay = SAVE_DELAY_MS): void {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.set(
    id,
    setTimeout(() => {
      pendingSaves.delete(id);
      saveNow(id);
      updateEditsLock();
    }, delay),
  );
  updateEditsLock();
}

// ロックは外さない(すぐ保存するときは、外してから持ち直す間に、サインアウトに数えられずに消されないように)。
// 保存しないときは、呼んだ側で外す
function cancelSave(id: string): void {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.delete(id);
}

// 端末から消し、送信待ちに積み、書き込み終えたら、ほかのタブにも知らせる。
// 書けなかったら知らせない(知らせを受けたタブは、端末を読み直さずに画面から外すため、端末に残っているメモが消えて見える)
function deleteNow(id: string): void {
  void deleteMemo(id).then((written) => {
    if (written) otherTabs.notify({ saved: [], deleted: [id] });
  });
}

// 取り消しの表示を消す(時間切れ・取り消した・戻した・ほかで削除された・ほかで戻されたとき)
function clearUndo(): void {
  clearTimeout(undoTimer);
  justTrashed = null;
}

// 消したメモを一覧から外し、そのメモについて持っているものも捨てる(書き込んでいる最中の保存は、終われば外れる)。
// ロックは呼んだ側で外す(まとめて消すときに、1回で済ませるため)
function forget(id: string): void {
  // もう戻せないため、取り消しの表示を消す
  if (justTrashed === id) clearUndo();
  cancelSave(id);
  unsaved.delete(id);
  setUnwritten(id, false);
  heldBodies.delete(id);
  removeById(all, id);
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

  // 全てのタブで、保存を待っている編集を書き終えるまで待つ。このタブの分は、その場で保存する。
  // 書き終えたら空を返す。しばらく待っても、書けずに書き直しを待っている編集があれば(容量の不足等)、待つのをやめて、
  // そのメモの ID を返す(全てのタブの分。書けるまで待ち続けると、サインアウトが終わらないため)。
  // 書けていない編集がなく、打ち続けている等で待ちきれないだけなら、待ち続ける
  async savedInAllTabs(): Promise<string[]> {
    flushPending();
    for (;;) {
      if (await editsSavedWithin(SIGN_OUT_WAIT_MS)) return [];
      const unwritten = await unwrittenInAllTabs();
      if (unwritten.length > 0) return unwritten;
    }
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
  update(id: string, body: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    if (isTooLong(body)) {
      if (!heldBodies.has(id)) heldBodies.set(id, all[i].body);
      all[i] = { ...all[i], body };
      return;
    }
    heldBodies.delete(id);
    all[i] = { ...all[i], body, updatedAt: Date.now() };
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
    if (indexOf(id) === -1) return;
    forget(id);
    updateEditsLock();
    deleteNow(id);
  },

  // サーバから受け取った変更(端末には保存済み)を一覧に出し、ほかのタブにも知らせる(変更がなければ知らせない)
  applyReceived(changes: AppliedChanges): void {
    otherTabs.received(changes);
  },

  // ほかのタブからの知らせ(端末から読み直した行)と、サーバから受け取った変更(applyReceived から)を一覧に出す。ほかのタブには知らせない。IndexedDB へは受け取った処理(sync.ts)か変更したタブが保存するため、
  // ここでは保存も送信待ちへの積み込みもしない
  applyRemote({ saved, deleted }: AppliedChanges): void {
    for (const id of deleted) forget(id);
    updateEditsLock();
    for (const memo of saved) {
      // 手元で変えて、まだ端末に書き込み終えていない項目(保存を待っている・書き込んでいる最中)と、本文が長すぎる間の本文は、
      // 手元の値を残す。手元の変更が後から送られて勝つ(長すぎる間は、短くしてから送られる)。ほかの項目は受け取ったものにする
      // (保存は変えた項目だけを送るため、ほかの項目を古いまま画面に残すと、送った後も画面だけ古い値になる)。
      // 長すぎる間に戻す本文は、受け取った本文にする(端末に保存されているのは、受け取った本文のため)。
      // ただし、長くなる前の本文を、まだ書き込み終えていない(0.5秒待ちの間・書き込んでいる最中)なら、その本文のままにする
      // (ほかの本文の編集と同じく、手元の編集が後から送られて勝つため)
      const local = all[indexOf(memo.id)];
      if (heldBodies.has(memo.id) && !editingFields(memo.id).has("body"))
        heldBodies.set(memo.id, memo.body);
      const next = local ? { ...memo, ...pickFields(local, keptFields(memo.id)) } : memo;
      putById(all, next);
      // 取り消しを出している間に、ほかでゴミ箱から戻された。もう取り消すものがないため、取り消しの表示を消す
      if (justTrashed === memo.id && next.trashedAt === null) clearUndo();
    }
    if (saved.length > 0) sortList();
  },
};
