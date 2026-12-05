import { env, exports } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'

type RemoteMemo = { id: string; body: string; createdAt: number; updatedAt: number; deletedAt: number | null }

let cookie: string

// ログインして、端末トークンの Cookie を覚える(このファイルのテストは、どれもログインした端末から使う)
beforeAll(async () => {
  const res = await exports.default.fetch('https://jeep.test/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase: env.PASSPHRASE }),
  })
  expect(res.status).toBe(204)
  const setCookie = res.headers.get('set-cookie')
  if (!setCookie) throw new Error('No cookie')
  cookie = setCookie.split(';')[0]
})

function api(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test/api/memos${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...init.headers },
  })
}

async function put(id: string, body: string, createdAt = 1, updatedAt = createdAt): Promise<void> {
  const res = await api(`/${id}`, { method: 'PUT', body: JSON.stringify({ body, createdAt, updatedAt }) })
  expect(res.status).toBe(204)
}

async function remove(id: string): Promise<void> {
  const res = await api(`/${id}`, { method: 'DELETE' })
  expect(res.status).toBe(204)
}

async function pull(since?: number): Promise<{ memos: RemoteMemo[]; seq: number }> {
  const res = await api(since === undefined ? '' : `?since=${since}`)
  expect(res.status).toBe(200)
  return res.json()
}

// 今の番号(次に受け取るときの since)
async function latestSeq(): Promise<number> {
  return (await pull()).seq
}

// テストのファイルごとに D1 は分けられるが、ファイルの中のテスト同士は同じ D1 を使う。
// そのため、どのテストも新しい ID を使い、受け取った中から自分の ID だけを見る
function newId(): string {
  return crypto.randomUUID()
}

describe('差分の受け取り(GET)', () => {
  it('since を省くと、削除したものも含めて全件を返す', async () => {
    const [kept, deleted] = [newId(), newId()]
    await put(kept, '残す')
    await put(deleted, '消す')
    await remove(deleted)

    const { memos } = await pull()
    expect(memos.find((m) => m.id === kept)).toMatchObject({ body: '残す', deletedAt: null })
    expect(memos.find((m) => m.id === deleted)?.deletedAt).toEqual(expect.any(Number))
  })

  it('since より後に変わったメモだけを、変わった順に返す', async () => {
    const [a, b, c] = [newId(), newId(), newId()]
    await put(a, 'a')
    const since = await latestSeq()
    await put(c, 'c')
    await put(b, 'b')

    const { memos, seq } = await pull(since)
    expect(memos.map((m) => m.id)).toEqual([c, b])
    // 返す番号は、次に受け取るときの since に使える(続けて受け取ると、もう何も返らない)
    expect((await pull(seq)).memos).toEqual([])
  })

  it('変わったものがなければ空で、番号は since のまま', async () => {
    const since = await latestSeq()
    expect(await pull(since)).toEqual({ memos: [], seq: since })
  })

  it('メモの形は画面の Memo と同じ名前で、中の番号(seq)は出さない', async () => {
    const id = newId()
    const since = await latestSeq()
    await put(id, '形', 10, 20)

    const { memos } = await pull(since)
    expect(memos).toEqual([{ id, body: '形', createdAt: 10, updatedAt: 20, deletedAt: null }])
  })
})

describe('追加と編集(PUT)', () => {
  it('編集すると、本文と更新時刻を上書きし、作成時刻は最初のまま', async () => {
    const id = newId()
    await put(id, '最初', 100, 100)
    await put(id, '編集', 999, 200)

    const memo = (await pull()).memos.find((m) => m.id === id)
    expect(memo).toMatchObject({ body: '編集', createdAt: 100, updatedAt: 200 })
  })

  it('編集も差分で伝わる', async () => {
    const id = newId()
    await put(id, '最初')
    const since = await latestSeq()
    await put(id, '編集')

    const { memos } = await pull(since)
    expect(memos).toMatchObject([{ id, body: '編集' }])
  })

  it('同じ内容を何度送っても、1件のまま(送り直しで重複しない)', async () => {
    const id = newId()
    await put(id, '同じ')
    await put(id, '同じ')

    const { memos } = await pull()
    expect(memos.filter((m) => m.id === id)).toHaveLength(1)
  })

  // 決めた動き。本文が変わったかは確かめず、送り直しでも番号を進める(ほかの端末が同じ内容をもう一度受け取るだけで害はない)
  it('同じ内容を送り直しても番号は進み、差分にもう一度出る', async () => {
    const id = newId()
    await put(id, '同じ')
    const since = await latestSeq()
    await put(id, '同じ')

    const { memos, seq } = await pull(since)
    expect(memos.map((m) => m.id)).toEqual([id])
    expect(seq).toBeGreaterThan(since)
  })

  it('端末の時刻(updatedAt)が古くても、サーバーに後から届いた方を採用する', async () => {
    const id = newId()
    await put(id, '新しい編集', 1, 2000)
    await put(id, '古い編集', 1, 1000)

    const memo = (await pull()).memos.find((m) => m.id === id)
    expect(memo).toMatchObject({ body: '古い編集', updatedAt: 1000 })
  })
})

describe('削除(DELETE)', () => {
  it('削除の印が付き、差分で伝わる', async () => {
    const id = newId()
    await put(id, '消す')
    const since = await latestSeq()
    await remove(id)

    const { memos } = await pull(since)
    expect(memos).toMatchObject([{ id, body: '消す' }])
    expect(memos[0].deletedAt).toEqual(expect.any(Number))
  })

  it('削除の時刻は、サーバーの時計で付ける', async () => {
    const id = newId()
    await put(id, '消す', 1, 1)
    const before = Date.now()
    await remove(id)
    const after = Date.now()

    const memo = (await pull()).memos.find((m) => m.id === id)
    expect(memo?.deletedAt).toBeGreaterThanOrEqual(before)
    expect(memo?.deletedAt).toBeLessThanOrEqual(after)
  })

  it('削除を優先する: 削除した後に届いた編集では、生き返らず、差分にも出ない', async () => {
    const id = newId()
    await put(id, '消す')
    await remove(id)
    const since = await latestSeq()
    await put(id, '生き返らせたい')

    expect((await pull(since)).memos).toEqual([])
    const memo = (await pull()).memos.find((m) => m.id === id)
    expect(memo).toMatchObject({ body: '消す', deletedAt: expect.any(Number) })
  })

  it('削除済みのメモをもう一度消しても、何もしない(削除の時刻も変えない)', async () => {
    const id = newId()
    await put(id, '消す')
    await remove(id)
    const first = (await pull()).memos.find((m) => m.id === id)?.deletedAt
    const since = await latestSeq()
    await remove(id)

    expect((await pull(since)).memos).toEqual([])
    expect((await pull()).memos.find((m) => m.id === id)?.deletedAt).toBe(first)
  })

  it('サーバーにないメモを消しても、何もしない', async () => {
    const id = newId()
    const since = await latestSeq()
    await remove(id)

    expect((await pull(since)).memos).toEqual([])
    expect((await pull()).memos.find((m) => m.id === id)).toBeUndefined()
  })
})
