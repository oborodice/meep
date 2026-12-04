import { openDB, type DBSchema, type IDBPObjectStore } from 'idb'
import type { Memo } from './memos.svelte'

// 送信待ち。メモごとに最新の1件だけ持つ(同じメモを何度編集しても上書きされて1件のまま)。
// put は「このメモを今の内容にする」、delete は「このメモを消す」。
// 中身は持たず、送るときに memos から最新の内容を読む
export type OutboxEntry = { id: string; op: 'put' | 'delete' }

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

type MemosStore = IDBPObjectStore<JeepDB, ['memos', 'outbox'], 'memos', 'readwrite'>

// メモへの書き込みと送信待ちへの積み込みを、1つのトランザクションで行う(片方だけ残らないように)。
// 保存は裏で行い、呼び出し側を待たせない。失敗はコンソールに出す
function writeWithOutbox(
  entry: OutboxEntry,
  write: (memos: MemosStore) => Promise<unknown>,
): void {
  db.then((db) => {
    const tx = db.transaction(['memos', 'outbox'], 'readwrite')
    return Promise.all([write(tx.objectStore('memos')), tx.objectStore('outbox').put(entry), tx.done])
  }).catch(console.error)
}

export function putMemo(memo: Memo): void {
  writeWithOutbox({ id: memo.id, op: 'put' }, (memos) => memos.put(memo))
}

export function deleteMemo(id: string): void {
  writeWithOutbox({ id, op: 'delete' }, (memos) => memos.delete(id))
}
