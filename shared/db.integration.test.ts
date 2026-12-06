import { describe, expect, it, vi } from 'vitest'
import type { RemoteMemo } from './api'
import {
  type OutboxEntry,
  applyRemote,
  countOutbox,
  deleteMemo,
  getAllMemos,
  getMemo,
  getOutbox,
  getSeq,
  onQueued,
  putMemo,
  removeOutboxEntry,
} from './db'
import type { Memo } from './memo'

// 端末のメモ
function memo(id: string, body = id): Memo {
  return { id, body, createdAt: 1, updatedAt: 1 }
}

// サーバーから受け取るメモ
function remote(id: string, body = id): RemoteMemo {
  return { ...memo(id, body), deletedAt: null }
}

// サーバーから受け取る、削除の知らせ
function deleted(id: string): RemoteMemo {
  return { ...memo(id), deletedAt: 5 }
}

// 送信待ちの形(印は積むたびに変わるため、何でもよい)
function entry(id: string, op: OutboxEntry['op']) {
  return { id, op, token: expect.any(String) }
}

// putMemo・deleteMemo は保存の終わりを待たずに戻るため、送る処理への知らせ(onQueued)を受けるまで待つ
const listeners: (() => void)[] = []
onQueued(() => listeners.shift()?.())
function queued(): Promise<void> {
  return new Promise((resolve) => listeners.push(resolve))
}

async function save(m: Memo): Promise<void> {
  const done = queued()
  putMemo(m)
  await done
}

async function remove(id: string): Promise<void> {
  const done = queued()
  deleteMemo(id)
  await done
}

// 保存して、送り終えた状態にする(送信待ちのない、手元のメモ)
async function saveSent(m: Memo): Promise<void> {
  await save(m)
  const [sent] = await getOutbox()
  await removeOutboxEntry(sent)
}

// 次の書き込みの後で失敗させる。容量の不足等で失敗したときと同じく、書き込みを送った後に、トランザクションごと取り消す。
// (IndexedDB に保存できない値を渡す方法は使わない。その場で例外になるだけで、トランザクションは取り消されないため)
function failNextWrite(): void {
  const put = IDBObjectStore.prototype.put
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (this: IDBObjectStore, ...args) {
    const request = put.apply(this, args)
    request.addEventListener('success', () => this.transaction.abort())
    return request
  })
}

describe('書き込みと送信待ち', () => {
  it('保存すると、メモと送信待ち(put)が両方残る', async () => {
    await save(memo('a'))
    expect(await getMemo('a')).toEqual(memo('a'))
    expect(await getOutbox()).toEqual([entry('a', 'put')])
  })

  it('消すと、メモが消え、送信待ちは delete になる', async () => {
    await save(memo('a'))
    await remove('a')
    expect(await getMemo('a')).toBeUndefined()
    expect(await getOutbox()).toEqual([entry('a', 'delete')])
  })

  it('同じメモを何度編集しても、送信待ちは1件のまま。積むたびに印(token)が変わる', async () => {
    await save(memo('a', '1回目'))
    const [first] = await getOutbox()
    await save(memo('a', '2回目'))

    expect(await getMemo('a')).toEqual(memo('a', '2回目'))
    expect(await countOutbox()).toBe(1)
    const [second] = await getOutbox()
    expect(second.token).not.toBe(first.token)
  })

  it('片方だけ残らない: 途中で失敗したら、メモも送信待ちも残さない', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    failNextWrite()
    putMemo(memo('a'))
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce())

    expect(await getAllMemos()).toEqual([])
    expect(await getOutbox()).toEqual([])
  })
})

describe('受け取った変更の反映(applyRemote)', () => {
  it('まだ何も受け取っていなければ、番号は0(初めは全件を受け取る)', async () => {
    expect(await getSeq()).toBe(0)
  })

  it('削除されていないメモは保存し、削除されたメモは消す。反映したものを返し、番号を覚える', async () => {
    await saveSent(memo('gone'))

    const applied = await applyRemote([remote('new'), deleted('gone')], 10)
    expect(applied).toEqual({ saved: [memo('new')], deleted: ['gone'] })
    expect(await getAllMemos()).toEqual([memo('new')])
    expect(await getSeq()).toBe(10)
  })

  it('手元にあるメモも、送信待ちがなければ、受け取った内容で上書きする', async () => {
    await saveSent(memo('a', '古い内容'))

    const applied = await applyRemote([remote('a', '新しい内容')], 1)
    expect(applied.saved).toEqual([memo('a', '新しい内容')])
    expect(await getMemo('a')).toEqual(memo('a', '新しい内容'))
  })

  it('削除を優先する: 送信待ちに手元の編集があっても、メモも送信待ちも消す', async () => {
    await save(memo('a', '手元の編集'))
    const applied = await applyRemote([deleted('a')], 1)

    expect(applied.deleted).toEqual(['a'])
    expect(await getMemo('a')).toBeUndefined()
    expect(await getOutbox()).toEqual([])
  })

  it('送信待ちのあるメモは、受け取った内容で上書きしない(まだ送っていない手元の変更を優先する)', async () => {
    await save(memo('a', '手元の編集'))
    const applied = await applyRemote([remote('a', 'サーバーの内容')], 1)

    expect(applied.saved).toEqual([])
    expect(await getMemo('a')).toEqual(memo('a', '手元の編集'))
    expect(await countOutbox()).toBe(1)
  })

  it('手元で消して、まだ送っていないメモは、受け取っても生き返らない', async () => {
    await save(memo('a'))
    await remove('a')
    const applied = await applyRemote([remote('a', 'サーバーの内容')], 1)

    expect(applied.saved).toEqual([])
    expect(await getMemo('a')).toBeUndefined()
    expect(await getOutbox()).toEqual([entry('a', 'delete')])
  })
})

describe('送り終えた後(removeOutboxEntry)', () => {
  it('送信待ちを消す', async () => {
    await save(memo('a'))
    const [entry] = await getOutbox()
    await removeOutboxEntry(entry)
    expect(await getOutbox()).toEqual([])
  })

  it('送っている間に積み直されていたら(印が違えば)、消さない', async () => {
    await save(memo('a', '送ったもの'))
    const [sent] = await getOutbox()
    await save(memo('a', '送っている間の編集'))

    await removeOutboxEntry(sent)
    expect(await countOutbox()).toBe(1)
  })

  it('送っている間に、受け取った削除で送信待ちが消えていたら、何もしない', async () => {
    await save(memo('a'))
    const [sent] = await getOutbox()
    await applyRemote([deleted('a')], 1)

    await expect(removeOutboxEntry(sent)).resolves.toBeUndefined()
    expect(await getOutbox()).toEqual([])
  })
})
