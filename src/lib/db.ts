import { openDB, type DBSchema } from 'idb'
import type { Memo } from './memos.svelte'

interface JeepDB extends DBSchema {
  memos: {
    key: string
    value: Memo
  }
}

// データの形を変えたら、バージョンを上げて upgrade に移し替えを書く
const DB_VERSION = 1

const db = openDB<JeepDB>('jeep', DB_VERSION, {
  upgrade(db) {
    db.createObjectStore('memos', { keyPath: 'id' })
  },
})

export async function getAllMemos(): Promise<Memo[]> {
  return (await db).getAll('memos')
}

// 保存は裏で行い、呼び出し側を待たせない。失敗はコンソールに出す
export function putMemo(memo: Memo): void {
  db.then((db) => db.put('memos', memo)).catch(console.error)
}

export function deleteMemo(id: string): void {
  db.then((db) => db.delete('memos', id)).catch(console.error)
}
