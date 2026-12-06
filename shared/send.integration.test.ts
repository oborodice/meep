import { describe, expect, it, vi } from 'vitest'
import { UnauthorizedError } from './api'
import { getMemo, getOutbox } from './db'
import { sendAll } from './send'
import { entry, memo, remove, save } from './test/memos'

// サーバーの代わり。送られたリクエストを覚え、answer が返す状態の番号で応える(通信の失敗は answer の中で投げる)
function server(answer: (url: string) => number | Promise<number> = () => 204) {
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => new Response(null, { status: await answer(url) }))
  vi.stubGlobal('fetch', fetch)
  return {
    // 送られたリクエスト(メソッドと URL)
    requests: () => fetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`),
    // 送られた本文と、その形(Content-Type)
    bodies: () => fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body))),
    contentTypes: () => fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get('content-type')),
  }
}

// 送信待ちは ID の順に読まれるため、どのテストも a・b・c の順に送る。
// 送る順番は決まりではない(別々のメモ同士は、どちらを先に送っても結果が変わらない)が、どこで止まったか・何が先に起きたかを確かめるのに使う

describe('送り終えたもの', () => {
  it('put は、最新の中身を PUT で送り、送信待ちから消す', async () => {
    const sent = server()
    await save(memo('a', '1回目'))
    await save(memo('a', '2回目'))

    await sendAll()
    expect(sent.requests()).toEqual(['PUT /api/memos/a'])
    expect(sent.bodies()).toEqual([{ body: '2回目', createdAt: 1, updatedAt: 1 }])
    // ないとサーバーが 400 を返し、送り直しても直らないとして捨てられてしまう
    expect(sent.contentTypes()).toEqual(['application/json'])
    expect(await getOutbox()).toEqual([])
  })

  it('delete は、DELETE で送り、送信待ちから消す', async () => {
    const sent = server()
    await save(memo('a'))
    await remove('a')

    await sendAll()
    expect(sent.requests()).toEqual(['DELETE /api/memos/a'])
    expect(await getOutbox()).toEqual([])
  })

  it('送信待ちが何件あっても、全部送る(順番は問わない)', async () => {
    const sent = server()
    await save(memo('a'))
    await save(memo('b'))
    await save(memo('c'))
    await remove('b')

    await sendAll()
    expect(sent.requests().toSorted()).toEqual(['DELETE /api/memos/b', 'PUT /api/memos/a', 'PUT /api/memos/c'])
    expect(await getOutbox()).toEqual([])
  })
})

describe('送れなかったもの', () => {
  it.each([400, 404])('%d は、送り直しても直らないため、記録して捨て、後ろを続けて送る', async (status) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sent = server((url) => (url.endsWith('/a') ? status : 204))
    await save(memo('a'))
    await save(memo('b'))

    await sendAll()
    expect(sent.requests()).toEqual(['PUT /api/memos/a', 'PUT /api/memos/b'])
    expect(error).toHaveBeenCalledWith(`Dropped outbox entry: put a (${status})`)
    expect(await getOutbox()).toEqual([])
  })

  it('401 は、ログインすれば送れるため、残して止まる(後ろも送らない)', async () => {
    const sent = server(() => 401)
    await save(memo('a'))
    await save(memo('b'))

    await expect(sendAll()).rejects.toThrow(UnauthorizedError)
    expect(sent.requests()).toEqual(['PUT /api/memos/a'])
    expect(await getOutbox()).toEqual([entry('a', 'put'), entry('b', 'put')])
  })

  it('500 は、送り直せば直るかもしれないため、残して止まる(後ろも送らない)', async () => {
    const sent = server(() => 500)
    await save(memo('a'))
    await save(memo('b'))

    await expect(sendAll()).rejects.toThrow('Failed to send outbox entry: put a (500)')
    expect(sent.requests()).toEqual(['PUT /api/memos/a'])
    expect(await getOutbox()).toEqual([entry('a', 'put'), entry('b', 'put')])
  })

  it('通信の失敗も、残して止まる', async () => {
    server(() => {
      throw new TypeError('Failed to fetch')
    })
    await save(memo('a'))

    await expect(sendAll()).rejects.toThrow('Failed to fetch')
    expect(await getOutbox()).toEqual([entry('a', 'put')])
  })
})

describe('送っている間の変化', () => {
  it('送っている間に同じメモが編集されたら、送り終えても送信待ちを消さない(次に送る)', async () => {
    server(async () => {
      await save(memo('a', '送っている間の編集'))
      return 204
    })
    await save(memo('a', '送ったもの'))

    await sendAll()
    expect(await getOutbox()).toEqual([entry('a', 'put')])
    expect(await getMemo('a')).toEqual(memo('a', '送っている間の編集'))
  })

  it('送信待ちを読んだ後にメモが消されていたら、送らずに次へ進む(削除の送信待ちは残り、次に送る)', async () => {
    const sent = server(async (url) => {
      if (url.endsWith('/a')) await remove('b')
      return 204
    })
    await save(memo('a'))
    await save(memo('b'))
    await save(memo('c'))

    await sendAll()
    expect(sent.requests()).toEqual(['PUT /api/memos/a', 'PUT /api/memos/c'])
    expect(await getOutbox()).toEqual([entry('b', 'delete')])
  })
})
