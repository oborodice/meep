export type Memo = {
  id: string
  body: string
  createdAt: number
  updatedAt: number
}

const list = $state<Memo[]>([])

export const memos = {
  get list(): readonly Memo[] {
    return list
  },

  add(body: string): Memo {
    const now = Date.now()
    const memo: Memo = { id: crypto.randomUUID(), body, createdAt: now, updatedAt: now }
    list.unshift(memo)
    return memo
  },
}
