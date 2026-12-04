export type Memo = {
  readonly id: string
  readonly body: string
  readonly createdAt: number
  readonly updatedAt: number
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

  update(id: string, patch: { body?: string }): void {
    const i = list.findIndex((memo) => memo.id === id)
    if (i !== -1) list[i] = { ...list[i], ...patch, updatedAt: Date.now() }
  },

  remove(id: string): void {
    const i = list.findIndex((memo) => memo.id === id)
    if (i !== -1) list.splice(i, 1)
  },
}
