import { deleteMemo, getAllMemos, putMemo, type AppliedChanges } from './db'
import type { Memo } from './memo'

// 編集は入力のたびに保存せず、この時間だけ間を置いてまとめて保存する
const SAVE_DELAY_MS = 500

const list = $state<Memo[]>([])
const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>()

// 同じブラウザのほかのタブに、このタブでの変更を知らせる。IndexedDB はタブ同士で共有されるが、
// 一覧はタブごとに持つため、知らせないとオフラインの間は揃わず、古い一覧のタブで編集すると上書きしてしまう。
// 自分が送った知らせは自分には届かない
const otherTabs = new BroadcastChannel('jeep-memos')
otherTabs.addEventListener('message', (e: MessageEvent<AppliedChanges>) => memos.applyRemote(e.data))

function notifyOtherTabs(changes: AppliedChanges): void {
  otherTabs.postMessage(changes)
}

// 端末に保存し、ほかのタブにも知らせる
function storeMemo(memo: Memo): void {
  putMemo(memo)
  notifyOtherTabs({ saved: [memo], deleted: [] })
}

// 書いた時刻の新しい順に並べる
function sortList(): void {
  list.sort((a, b) => b.createdAt - a.createdAt)
}

function indexOf(id: string): number {
  return list.findIndex((memo) => memo.id === id)
}

function saveNow(id: string): void {
  const i = indexOf(id)
  if (i === -1) return
  // $state のプロキシのままでは IndexedDB に保存できず、ほかのタブにも送れないため、素のオブジェクトにする
  storeMemo($state.snapshot(list[i]))
}

function saveLater(id: string): void {
  clearTimeout(pendingSaves.get(id))
  pendingSaves.set(
    id,
    setTimeout(() => {
      pendingSaves.delete(id)
      saveNow(id)
    }, SAVE_DELAY_MS),
  )
}

function cancelSave(id: string): void {
  clearTimeout(pendingSaves.get(id))
  pendingSaves.delete(id)
}

// 画面を離れる前に、間を置いている保存を済ませる
function flushPendingSaves(): void {
  for (const [id, timer] of pendingSaves) {
    clearTimeout(timer)
    saveNow(id)
  }
  pendingSaves.clear()
}

addEventListener('pagehide', flushPendingSaves)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingSaves()
})

export const memos = {
  get list(): readonly Memo[] {
    return list
  },

  // IndexedDB から読み込んで一覧に足す。読み込みの前に追加されたメモは残す
  async load(): Promise<void> {
    const stored = await getAllMemos()
    const known = new Set(list.map((memo) => memo.id))
    list.push(...stored.filter((memo) => !known.has(memo.id)))
    sortList()
  },

  add(body: string): Memo {
    const now = Date.now()
    const memo: Memo = { id: crypto.randomUUID(), body, createdAt: now, updatedAt: now }
    list.unshift(memo)
    storeMemo(memo)
    return memo
  },

  update(id: string, patch: { body?: string }): void {
    const i = indexOf(id)
    if (i === -1) return
    list[i] = { ...list[i], ...patch, updatedAt: Date.now() }
    saveLater(id)
  },

  remove(id: string): void {
    const i = indexOf(id)
    if (i === -1) return
    list.splice(i, 1)
    cancelSave(id)
    deleteMemo(id)
    notifyOtherTabs({ saved: [], deleted: [id] })
  },

  // ほかの端末・ほかのタブの変更を一覧に出す。IndexedDB へは受け取った処理(sync.ts)か変更したタブが保存するため、
  // ここでは保存も送信待ちへの積み込みもしない
  applyRemote({ saved, deleted }: AppliedChanges): void {
    for (const id of deleted) {
      cancelSave(id)
      const i = indexOf(id)
      if (i !== -1) list.splice(i, 1)
    }
    for (const memo of saved) {
      // 入力中(保存を待っている)のメモは上書きしない。手元の編集が後から送られて勝つ
      if (pendingSaves.has(memo.id)) continue
      const i = indexOf(memo.id)
      if (i === -1) list.push(memo)
      else list[i] = memo
    }
    if (saved.length > 0) sortList()
  },
}
