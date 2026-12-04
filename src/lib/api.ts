import type { Memo } from './memos.svelte'

// サーバー(/api)の呼び方をここに集める。画面側で外と通信するのはこのファイルだけ。
// 応答の扱い(成功・送り直し等)は呼び出し側が決めるため、Response をそのまま返す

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
