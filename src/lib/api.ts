import type { Memo } from './memo'

// サーバー(/api)の呼び方をここに集める。外と通信するのはこのファイルだけ(画面からも Service Worker からも使う)。
// 応答の扱い(成功・送り直し等)は呼び出し側が決めるため、Response をそのまま返す

// サーバーから受け取るメモ。削除したメモは deletedAt に時刻が入る
export type RemoteMemo = Memo & { deletedAt: number | null }

// since より後に変わったメモを受け取る。返る seq は次の since。失敗したら投げる
export async function getMemos(since: number): Promise<{ memos: RemoteMemo[]; seq: number }> {
  const response = await fetch(`/api/memos?since=${since}`)
  if (!response.ok) throw new Error(`Failed to fetch memos (${response.status})`)
  return response.json()
}

export function putMemo({ id, body, createdAt, updatedAt }: Memo): Promise<Response> {
  return fetch(`/api/memos/${id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ body, createdAt, updatedAt }),
  })
}

export function deleteMemo(id: string): Promise<Response> {
  return fetch(`/api/memos/${id}`, { method: 'DELETE' })
}
