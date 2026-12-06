import { deleteMemo, getAllMemos, putMemo, type AppliedChanges } from "#shared/db";
import type { Memo } from "#shared/memo";

// 編集は入力のたびに保存せず、この時間だけ間を置いてまとめて保存する
const SAVE_DELAY_MS = 500;
// 削除は、この時間だけ取り消せる。その間は端末とサーバーに削除を反映しない
// (サーバーは削除済みのメモを生き返らせないため、取り消せる間は送らずに待つ)
const UNDO_REMOVE_MS = 5_000;

const list = $state<Memo[]>([]);
// 端末の保存から読み終えたか(読み終えるまでは、メモがないとは言えない)
let loaded = $state(false);
const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>();
// 取り消せる間の、削除したメモ(一度に1つだけ)
let removed = $state<Memo | null>(null);
let removeTimer: ReturnType<typeof setTimeout> | undefined;

// 同じブラウザのほかのタブに、このタブでの変更を知らせる。IndexedDB はタブ同士で共有されるが、
// 一覧はタブごとに持つため、知らせないとオフラインの間は揃わず、古い一覧のタブで編集すると上書きしてしまう。
// 自分が送った知らせは自分には届かない
const otherTabs = new BroadcastChannel("jeep-memos");
otherTabs.addEventListener("message", (e: MessageEvent<AppliedChanges>) =>
  memos.applyRemote(e.data),
);

function notifyOtherTabs(changes: AppliedChanges): void {
  otherTabs.postMessage(changes);
}

// 端末に保存し、ほかのタブにも知らせる
function storeMemo(memo: Memo): void {
  putMemo(memo);
  notifyOtherTabs({ saved: [memo], deleted: [] });
}

// 書いた時刻の新しい順に並べる
function sortList(): void {
  list.sort((a, b) => b.createdAt - a.createdAt);
}

function indexOf(id: string): number {
  return list.findIndex((memo) => memo.id === id);
}

function saveNow(id: string): void {
  const i = indexOf(id);
  if (i === -1) return;
  // $state のプロキシのままでは IndexedDB に保存できず、ほかのタブにも送れないため、素のオブジェクトにする
  storeMemo($state.snapshot(list[i]));
}

function saveLater(id: string): void {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.set(
    id,
    setTimeout(() => {
      pendingSaves.delete(id);
      saveNow(id);
    }, SAVE_DELAY_MS),
  );
}

function cancelSave(id: string): void {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.delete(id);
}

// 端末から消し、送信待ちに積み、ほかのタブにも知らせる
function deleteNow(id: string): void {
  deleteMemo(id);
  notifyOtherTabs({ saved: [], deleted: [id] });
}

// 取り消せる状態を終える(確定・取り消し・ほかで削除されたとき)
function clearRemoved(): void {
  clearTimeout(removeTimer);
  removed = null;
}

// 取り消せる間の削除を確定する
function commitRemoval(): void {
  if (!removed) return;
  const { id } = removed;
  clearRemoved();
  deleteNow(id);
}

// 画面を離れる前に、間を置いている保存と、取り消せる間の削除を済ませる
function flushPending(): void {
  for (const [id, timer] of pendingSaves) {
    clearTimeout(timer);
    saveNow(id);
  }
  pendingSaves.clear();
  commitRemoval();
}

addEventListener("pagehide", flushPending);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushPending();
});

export const memos = {
  get list(): readonly Memo[] {
    return list;
  },

  // 端末の保存から読み終えたか。メモがないときの表示を、読み込みの間に出さないために使う
  get loaded(): boolean {
    return loaded;
  },

  // IndexedDB から読み込んで一覧に足す。読み込みの前に追加されたメモは残す
  async load(): Promise<void> {
    const stored = await getAllMemos();
    const known = new Set(list.map((memo) => memo.id));
    list.push(...stored.filter((memo) => !known.has(memo.id)));
    sortList();
    loaded = true;
  },

  add(body: string): Memo {
    const now = Date.now();
    const memo: Memo = {
      id: crypto.randomUUID(),
      body,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
    };
    list.unshift(memo);
    storeMemo(memo);
    return memo;
  },

  update(id: string, patch: { body?: string }): void {
    const i = indexOf(id);
    if (i === -1) return;
    list[i] = { ...list[i], ...patch, updatedAt: Date.now() };
    saveLater(id);
  },

  // 取り消せる間の、削除したメモ(取り消しの表示に使う)
  get removed(): Memo | null {
    return removed;
  },

  // 一覧からすぐ外し、少し待ってから削除を確定する(その間は undoRemove で戻せる)
  remove(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    // 保存を待っている編集は先に保存し、取り消したときに最新の内容で戻せるようにする
    if (pendingSaves.has(id)) {
      cancelSave(id);
      saveNow(id);
    }
    // 前に削除したメモは、ここで確定する(取り消せるのは直前の1つだけ)
    commitRemoval();
    removed = $state.snapshot(list[i]);
    list.splice(i, 1);
    removeTimer = setTimeout(commitRemoval, UNDO_REMOVE_MS);
  },

  undoRemove(): void {
    if (!removed) return;
    list.push(removed);
    sortList();
    clearRemoved();
  },

  // 取り消しを出さずに、すぐ削除する(空にしたカードを消すとき。取り消して空のカードに戻す意味がないため)
  removeNow(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    list.splice(i, 1);
    cancelSave(id);
    deleteNow(id);
  },

  // ほかの端末・ほかのタブの変更を一覧に出す。IndexedDB へは受け取った処理(sync.ts)か変更したタブが保存するため、
  // ここでは保存も送信待ちへの積み込みもしない
  applyRemote({ saved, deleted }: AppliedChanges): void {
    for (const id of deleted) {
      // 取り消せる間に、ほかで削除された。もう取り消せないため、取り消しの表示を消す
      if (removed?.id === id) clearRemoved();
      cancelSave(id);
      const i = indexOf(id);
      if (i !== -1) list.splice(i, 1);
    }
    for (const memo of saved) {
      // 入力中(保存を待っている)のメモは上書きしない。手元の編集が後から送られて勝つ
      if (pendingSaves.has(memo.id)) continue;
      // 取り消せる間の削除したメモは、一覧に戻さない(この後、削除が確定する)
      if (removed?.id === memo.id) continue;
      const i = indexOf(memo.id);
      if (i === -1) list.push(memo);
      else list[i] = memo;
    }
    if (saved.length > 0) sortList();
  },
};
