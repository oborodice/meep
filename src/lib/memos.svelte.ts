import { deleteMemo, getAllMemos, putMemo, type AppliedChanges } from './db'

export type Memo = {
  readonly id: string
  readonly body: string
  readonly createdAt: number
  readonly updatedAt: number
}

// 空白・改行だけのメモは空とみなす
export function isBlank(body: string): boolean {
  return body.trim() === ''
}

// 編集は入力のたびに保存せず、この時間だけ間を置いてまとめて保存する
const SAVE_DELAY_MS = 500

const list = $state<Memo[]>([])
const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>()

// 書いた時刻の新しい順に並べる
function sortList(): void {
  list.sort((a, b) => b.createdAt - a.createdAt)
}

function indexOf(id: string): number {
  return list.findIndex((memo) => memo.id === id)
}

function saveNow(id: string): void {
  const i = indexOf(id)
  // $state のプロキシのままでは IndexedDB に保存できないため、素のオブジェクトにする
  if (i !== -1) putMemo($state.snapshot(list[i]))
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
    putMemo(memo)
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
  },

  // ほかの端末の変更(IndexedDB に反映済み)を一覧に出す。送信待ちには積まない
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
