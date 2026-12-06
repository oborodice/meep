import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RemoteMemo } from '#shared/api'
import { server } from '#shared/test/server'

const SECOND = 1000
const MINUTE = 60 * SECOND

// ブラウザの代わり

// 画面(document)の代わり。表か裏か(visibilityState)と、その切り替えの知らせを持つ
let page: EventTarget & { visibilityState: DocumentVisibilityState }
// window の代わり。オンラインに戻った知らせを送るのに使う
let windowEvents: EventTarget

function setVisibility(state: DocumentVisibilityState): void {
  page.visibilityState = state
  page.dispatchEvent(new Event('visibilitychange'))
}

// 準備

beforeEach(() => {
  // 送り直し(5秒〜5分)と受け取り(30秒ごと)の間隔は待てないため、偽の時計で進める。
  // IndexedDB の代わりは setImmediate で動くため、それは偽にしない
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
  // sync.ts は、送っている最中か・次の送り直しまでの間等をファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules()
})

afterEach(() => {
  vi.useRealTimers()
})

// 失敗を確かめるテストで、コンソールに出るエラーを黙らせる(出たかを確かめるときは、返す spy を使う)
function silenceErrors() {
  return vi.spyOn(console, 'error').mockImplementation(() => {})
}

// 読み込む処理

type Options = {
  loggedIn?: boolean
  onLine?: boolean
  visible?: boolean
  serviceWorker?: unknown
}

// ブラウザの仕組みを置いてから、同期の処理と、それが使う状態・補助を読み込む(読み込み直した同じものを使うため、まとめて読み込む)
async function load({ loggedIn = true, onLine = true, visible = true, serviceWorker }: Options = {}) {
  const stored = new Map(loggedIn ? [['jeep:logged-in', '1']] : [])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  })
  page = Object.assign(new EventTarget(), {
    visibilityState: (visible ? 'visible' : 'hidden') as DocumentVisibilityState,
  })
  vi.stubGlobal('document', page)
  windowEvents = new EventTarget()
  vi.stubGlobal('addEventListener', windowEvents.addEventListener.bind(windowEvents))
  vi.stubGlobal('navigator', serviceWorker === undefined ? { onLine } : { onLine, serviceWorker })
  // ほかのタブへの知らせ。本物では、前のテストで読み込んだものの通り道も残っていて、知らせが届いてしまう(テスト同士が混ざる)ため、何もしない代わりを置く
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      addEventListener() {}
      postMessage() {}
    },
  )
  return {
    ...(await import('./sync')),
    ...(await import('./sync-status.svelte')),
    ...(await import('../auth/session.svelte')),
    ...(await import('../memos/memos.svelte')),
    ...(await import('#shared/db')),
    helpers: await import('#shared/test/memos'),
  }
}

// 待つ処理

// Node.js の setImmediate。偽の時計で止まらず、IndexedDB の代わりもこれで動く。
// src/ の型チェックはブラウザ向けで Node.js の型がないため、ここで型を付けて取り出す
const setImmediate = (globalThis as unknown as { setImmediate: (callback: () => void) => void }).setImmediate

// 端末の保存(IndexedDB の代わり)と、送る・受け取る処理が終わるのを待つ。
// 終わったかは確かめず、100回順番を譲り、その間に終わる分を待つ(今のテストでは足りている)
async function idle(): Promise<void> {
  for (let i = 0; i < 100; i++) await new Promise<void>((resolve) => setImmediate(resolve))
}

// 偽の時計を進め、その間に動いた処理が終わるまで待つ
async function wait(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms)
  await idle()
}

// 開けるまで待たせる仕掛け。送っている最中・受け取りの最中を作るのに使う
function gate() {
  let open!: () => void
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { opened, open }
}

// サーバーの応え方

type Changes = { memos: RemoteMemo[]; seq: number }

// 受け取り(GET /api/memos?since=)か。送る(PUT・DELETE)の URL には付かない
function isPull(url: string): boolean {
  return url.includes('?since=')
}

// 受け取りには changes を、送る(PUT・DELETE)には status で応える。
// 途中で応えを変えるときは、今の値を返す関数を渡す
function answers(status: number | (() => number) = 204, changes: Changes | (() => Changes) = { memos: [], seq: 0 }) {
  return (url: string) => {
    if (isPull(url)) return Response.json(typeof changes === 'function' ? changes() : changes)
    return typeof status === 'function' ? status() : status
  }
}

// 送るリクエストだけ(受け取りを除く)
function sends(requests: string[]): string[] {
  return requests.filter((request) => !isPull(request))
}

// 受け取りのリクエストだけ
function pulls(requests: string[]): string[] {
  return requests.filter(isPull)
}

describe('送る時機', () => {
  it('開いたとき、前に送り損ねた送信待ちを送る', async () => {
    const sent = server(answers())
    const { startSync, helpers } = await load()
    await helpers.save(helpers.memo('a'))

    startSync()
    await idle()
    expect(sends(sent.requests())).toEqual(['PUT /api/memos/a'])
  })

  it('積んだとき、すぐに送る', async () => {
    const sent = server(answers())
    const { startSync, helpers } = await load()
    startSync()
    await idle()

    await helpers.save(helpers.memo('a'))
    await idle()
    expect(sends(sent.requests())).toEqual(['PUT /api/memos/a'])
  })

  it('オンラインに戻ったとき、送り直しを待たずに送る', async () => {
    let status = 500
    const sent = server(answers(() => status))
    silenceErrors()
    const { startSync, helpers } = await load()
    await helpers.save(helpers.memo('a'))
    startSync()
    await idle()

    status = 204
    windowEvents.dispatchEvent(new Event('online'))
    await idle()
    expect(sends(sent.requests())).toEqual(['PUT /api/memos/a', 'PUT /api/memos/a'])
  })

  it('画面に戻ったとき、送り直しを待たずに送る(裏にある間に送り損ねた分)', async () => {
    let status = 500
    const sent = server(answers(() => status))
    silenceErrors()
    const { startSync, helpers } = await load({ visible: false })
    startSync()
    await helpers.save(helpers.memo('a'))
    await idle()

    status = 204
    setVisibility('visible')
    await idle()
    expect(sends(sent.requests())).toEqual(['PUT /api/memos/a', 'PUT /api/memos/a'])
  })

  it('送っている最中に積まれたら、二重には送らず、終わった後にもう一度送る', async () => {
    const sending = gate()
    let inFlight = 0
    let maxInFlight = 0
    const sent = server(async (url) => {
      if (isPull(url)) return answers()(url)
      maxInFlight = Math.max(maxInFlight, ++inFlight)
      if (url.endsWith('/a')) await sending.opened
      inFlight--
      return 204
    })
    const { startSync, helpers } = await load()
    await helpers.save(helpers.memo('a'))
    startSync()
    await idle()

    await helpers.save(helpers.memo('b'))
    await idle()
    sending.open()
    await idle()
    expect(sends(sent.requests())).toEqual(['PUT /api/memos/a', 'PUT /api/memos/b'])
    expect(maxInFlight).toBe(1)
  })
})

describe('送り直し', () => {
  it('失敗したら記録して5秒後に送り直し、続くたびに間を倍にし、5分で止める', async () => {
    const sent = server(answers(500))
    const error = silenceErrors()
    const { startSync, helpers } = await load()
    await helpers.save(helpers.memo('a'))
    startSync()
    await idle()
    expect(error).toHaveBeenCalledOnce()

    const delays = [5, 10, 20, 40, 80, 160, 300, 300].map((s) => s * SECOND)
    for (const [i, delay] of delays.entries()) {
      await wait(delay - 1)
      expect(sends(sent.requests())).toHaveLength(i + 1)
      await wait(1)
      expect(sends(sent.requests())).toHaveLength(i + 2)
    }
  })

  it('送れたら、送り直しの間を5秒に戻す', async () => {
    let status = 500
    const sent = server(answers(() => status))
    silenceErrors()
    const { startSync, helpers } = await load()
    await helpers.save(helpers.memo('a'))
    startSync()
    await idle()
    await wait(5 * SECOND)
    // ここまでで2回失敗し、次の送り直しは10秒後
    status = 204
    await wait(10 * SECOND)
    expect(sends(sent.requests())).toHaveLength(3)

    status = 500
    await helpers.save(helpers.memo('b'))
    await idle()
    await wait(5 * SECOND)
    expect(sends(sent.requests())).toHaveLength(5)
  })
})

describe('受け取る', () => {
  it('送り終えてから受け取り、端末と画面に反映する', async () => {
    const { startSync, memos, getSeq, helpers } = await load()
    const sent = server(answers(204, { memos: [helpers.remote('x')], seq: 7 }))
    await helpers.save(helpers.memo('a'))

    startSync()
    await idle()
    expect(sent.requests()).toEqual(['PUT /api/memos/a', 'GET /api/memos?since=0'])
    expect(await getSeq()).toBe(7)
    expect(memos.list.map((memo) => memo.id)).toEqual(['x'])
  })

  it('前回受け取った番号から受け取る', async () => {
    let seq = 7
    const sent = server(answers(204, () => ({ memos: [], seq })))
    const { startSync } = await load()
    startSync()
    await idle()

    seq = 9
    await wait(30 * SECOND)
    await wait(30 * SECOND)
    expect(pulls(sent.requests())).toEqual([
      'GET /api/memos?since=0',
      'GET /api/memos?since=7',
      'GET /api/memos?since=9',
    ])
  })

  it('画面を開いている間は30秒ごとに受け取り、裏に回ったら止め、戻ったら再開する', async () => {
    const sent = server(answers())
    const { startSync } = await load()
    startSync()
    await idle()
    const first = pulls(sent.requests()).length

    await wait(30 * SECOND)
    expect(pulls(sent.requests())).toHaveLength(first + 1)

    setVisibility('hidden')
    await wait(60 * SECOND)
    expect(pulls(sent.requests())).toHaveLength(first + 1)

    // 戻ったときは、送り終えたときにも受け取るため、その分を除いて数える
    setVisibility('visible')
    await idle()
    const back = pulls(sent.requests()).length
    await wait(30 * SECOND)
    expect(pulls(sent.requests())).toHaveLength(back + 1)
  })

  it('裏で開いたときは、30秒ごとには受け取らない', async () => {
    const sent = server(answers())
    const { startSync } = await load({ visible: false })
    startSync()
    await idle()
    const first = pulls(sent.requests()).length

    await wait(60 * SECOND)
    expect(pulls(sent.requests())).toHaveLength(first)
  })

  it('オフラインと分かっているときは、受け取らない', async () => {
    const sent = server(answers())
    const { startSync } = await load({ onLine: false })
    startSync()
    await wait(60 * SECOND)
    expect(pulls(sent.requests())).toEqual([])
  })

  it('受け取りの最中は、重ねて受け取らない', async () => {
    const pulling = gate()
    const sent = server(async (url) => {
      if (isPull(url)) await pulling.opened
      return answers()(url)
    })
    const { startSync } = await load()
    startSync()
    await idle()

    await wait(30 * SECOND)
    expect(pulls(sent.requests())).toHaveLength(1)
    // 後片付け。開けないと、受け取りが終わらないまま残る
    pulling.open()
    await idle()
  })

  it('失敗したら記録だけして、次のきっかけで受け取り直す', async () => {
    let failing = true
    const sent = server((url) => (failing && isPull(url) ? 500 : answers(204, { memos: [], seq: 3 })(url)))
    const error = silenceErrors()
    const { startSync, getSeq } = await load()
    startSync()
    await idle()
    expect(error).toHaveBeenCalledOnce()

    failing = false
    await wait(30 * SECOND)
    expect(pulls(sent.requests())).toHaveLength(2)
    expect(await getSeq()).toBe(3)
  })
})

describe('ログインが要るとき(401)', () => {
  it('送って 401 なら、ログインが要る状態にして止める(送り直さず、送れていないとも出さない)', async () => {
    const sent = server(answers(401))
    const { startSync, session, syncStatus, helpers } = await load()
    await helpers.save(helpers.memo('a'))
    startSync()
    await idle()

    expect(session.loginRequired).toBe(true)
    expect(syncStatus.failing).toBe(false)
    await wait(10 * MINUTE)
    expect(sent.requests()).toEqual(['PUT /api/memos/a'])
  })

  it('受け取って 401 なら、ログインが要る状態にする', async () => {
    server((url) => (isPull(url) ? 401 : 204))
    const { startSync, session } = await load()
    startSync()
    await idle()
    expect(session.loginRequired).toBe(true)
  })

  it('ログインが要る間は、積んでも送りも受け取りもしない', async () => {
    const sent = server(answers())
    const { startSync, helpers } = await load({ loggedIn: false })
    startSync()
    await helpers.save(helpers.memo('a'))
    await wait(MINUTE)
    expect(sent.requests()).toEqual([])
  })

  it('ログインし直したら(resumeSync)、送ってから受け取る', async () => {
    const sent = server(answers())
    const { startSync, resumeSync, session, helpers } = await load({ loggedIn: false })
    startSync()
    await helpers.save(helpers.memo('a'))
    await idle()

    expect(await session.login('合言葉')).toEqual({ kind: 'ok' })
    resumeSync()
    await idle()
    expect(sent.requests()).toEqual(['POST /api/auth/login', 'PUT /api/memos/a', 'GET /api/memos?since=0'])
  })
})

describe('同期の状態', () => {
  it('送れなかったら「送れていない」を立て、送れたら下ろす', async () => {
    let status = 500
    server(answers(() => status))
    silenceErrors()
    const { startSync, syncStatus, helpers } = await load()
    await helpers.save(helpers.memo('a'))
    startSync()
    await idle()
    expect(syncStatus.failing).toBe(true)

    status = 204
    await wait(5 * SECOND)
    expect(syncStatus.failing).toBe(false)
  })

  it('送信待ちの件数を、開いたとき・積んだとき・送り終えたときに数え直す', async () => {
    let status = 500
    server(answers(() => status))
    silenceErrors()
    const { startSync, syncStatus, helpers } = await load()
    await helpers.save(helpers.memo('a'))

    // 開いたとき(送るのに失敗し、残る)
    startSync()
    await idle()
    expect(syncStatus.pending).toBe(1)

    // 積んだとき
    await helpers.save(helpers.memo('b'))
    await idle()
    expect(syncStatus.pending).toBe(2)

    // 送り終えたとき
    status = 204
    await wait(5 * MINUTE)
    expect(syncStatus.pending).toBe(0)
  })

  it('画面に戻ったときも数え直す(裏にある間に Service Worker が送った分)', async () => {
    server(answers())
    // ログインが要る間は送らないため、数え直すのは画面に戻ったときだけになる
    const { startSync, syncStatus, getOutbox, removeOutboxEntry, helpers } = await load({ loggedIn: false })
    startSync()
    await helpers.save(helpers.memo('a'))
    await idle()
    expect(syncStatus.pending).toBe(1)

    setVisibility('hidden')
    // Service Worker が送り、送信待ちから消した
    const [entry] = await getOutbox()
    await removeOutboxEntry(entry)
    setVisibility('visible')
    await idle()
    expect(syncStatus.pending).toBe(0)
  })
})

describe('画面を閉じた後に任せる(Background Sync)', () => {
  function serviceWorker(register: (tag: string) => Promise<void>) {
    return { ready: Promise.resolve({ sync: { register } }) }
  }

  it('画面が裏に回ったら、ブラウザに送るよう頼む', async () => {
    server(answers())
    const register = vi.fn(async () => {})
    const { startSync } = await load({ serviceWorker: serviceWorker(register) })
    startSync()
    await idle()
    expect(register).not.toHaveBeenCalled()

    setVisibility('hidden')
    await idle()
    expect(register).toHaveBeenCalledWith('outbox')
  })

  it('画面が裏にある間に積まれたら、ブラウザに送るよう頼む', async () => {
    server(answers())
    const register = vi.fn(async () => {})
    const { startSync, helpers } = await load({ visible: false, serviceWorker: serviceWorker(register) })
    startSync()
    await idle()

    await helpers.save(helpers.memo('a'))
    await idle()
    expect(register).toHaveBeenCalledWith('outbox')
  })

  it('許可されていないブラウザ(Brave)では、エラーを出さない。ほかのエラーは記録する', async () => {
    server(answers())
    const error = silenceErrors()
    let failure: Error = new DOMException('denied', 'NotAllowedError')
    const { startSync } = await load({ serviceWorker: serviceWorker(async () => Promise.reject(failure)) })
    startSync()
    await idle()

    setVisibility('hidden')
    await idle()
    expect(error).not.toHaveBeenCalled()

    failure = new Error('unexpected')
    setVisibility('visible')
    setVisibility('hidden')
    await idle()
    expect(error).toHaveBeenCalledWith(failure)
  })

  it('Background Sync のないブラウザ(iPhone・Firefox)では、エラーを出さない', async () => {
    server(answers())
    const error = silenceErrors()
    const { startSync } = await load({ serviceWorker: { ready: Promise.resolve({}) } })
    startSync()
    setVisibility('hidden')
    await idle()
    expect(error).not.toHaveBeenCalled()
  })

  it('Service Worker のないブラウザでは、何もしない', async () => {
    server(answers())
    const error = silenceErrors()
    const { startSync } = await load()
    startSync()
    setVisibility('hidden')
    await idle()
    expect(error).not.toHaveBeenCalled()
  })
})
