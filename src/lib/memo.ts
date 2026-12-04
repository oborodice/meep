// メモの形。画面・端末の保存・通信のどこからでも使うため、画面の状態(memos.svelte.ts)とは分けて置く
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
