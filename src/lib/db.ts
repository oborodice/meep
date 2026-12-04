import { openDB, type DBSchema, type IDBPObjectStore } from 'idb'
import type { Memo } from './memos.svelte'

// 送信待ち。メモごとに最新の1件だけ持つ(同じメモを何度編集しても上書きされて1件のまま)。
// put は「このメモを今の内容にする」、delete は「このメモを消す」。
// 中身は持たず、送るときに memos から最新の内容を読む。
// token は積むたびに変わる。送っている間に積み直されたかを見分け、新しい変更を消さないために使う
export type OutboxEntry = { id: string; op: 'put' | 'delete'; token: string }

interface JeepDB extends DBSchema {
  memos: {
    key: string
    value: Memo
  }
  outbox: {
    key: string
    value: OutboxEntry
  }
}

// データの形を変えたら、バージョンを上げる。
// 開発中は、上げたら全部消して今の形で作り直す(手元のデータは消える)。
// 毎日使い始めて端末に大事なメモが乗るようになったら、この方式をやめて移し替えを書く
const DB_VERSION = 2

const db = openDB<JeepDB>('jeep', DB_VERSION, {
  upgrade(db) {
    for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name)
    db.createObjectStore('memos', { keyPath: 'id' })
    db.createObjectStore('outbox', { keyPath: 'id' })
  },
})

export async function getAllMemos(): Promise<Memo[]> {
  return (await db).getAll('memos')
}

export async function getMemo(id: string): Promise<Memo | undefined> {
  return (await db).get('memos', id)
}

export async function getOutbox(): Promise<OutboxEntry[]> {
  return (await db).getAll('outbox')
}

// 送り終えた送信待ちを消す。送っている間に同じメモが積み直されていたら(token が違えば)消さない
export async function removeOutboxEntry(entry: OutboxEntry): Promise<void> {
  const tx = (await db).transaction('outbox', 'readwrite')
  const current = await tx.store.get(entry.id)
  if (current?.token === entry.token) await tx.store.delete(entry.id)
  await tx.done
}

// 送信待ちに積んだことを知らせる先(送る処理)。db.ts は通信を知らないため、外から登録してもらう
const queuedListeners: (() => void)[] = []

export function onQueued(listener: () => void): void {
  queuedListeners.push(listener)
}

type MemosStore = IDBPObjectStore<JeepDB, ['memos', 'outbox'], 'memos', 'readwrite'>

// メモへの書き込みと送信待ちへの積み込みを、1つのトランザクションで行う(片方だけ残らないように)。
// 保存は裏で行い、呼び出し側を待たせない。失敗はコンソールに出す
function writeWithOutbox(
  id: string,
  op: OutboxEntry['op'],
  write: (memos: MemosStore) => Promise<unknown>,
): void {
  const entry: OutboxEntry = { id, op, token: crypto.randomUUID() }
  db.then((db) => {
    const tx = db.transaction(['memos', 'outbox'], 'readwrite')
    return Promise.all([write(tx.objectStore('memos')), tx.objectStore('outbox').put(entry), tx.done])
  })
    .then(() => queuedListeners.forEach((listener) => listener()))
    .catch(console.error)
}

export function putMemo(memo: Memo): void {
  writeWithOutbox(memo.id, 'put', (memos) => memos.put(memo))
}

export function deleteMemo(id: string): void {
  writeWithOutbox(id, 'delete', (memos) => memos.delete(id))
}
