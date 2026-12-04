import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

type MemoRow = {
  id: string
  body: string
  created_at: number
  updated_at: number
  deleted_at: number | null
  seq: number
}

const timestamp = z.int().min(0) // ミリ秒
const idParam = z.object({ id: z.uuid() })
const memoInput = z.object({ body: z.string(), createdAt: timestamp, updatedAt: timestamp })

const memos = new Hono<{ Bindings: Env }>()

// since より後に変わったメモを返す(削除したメモも含む)。since を省くと全件。
// 返す seq は、次に取得するときの since に使う
memos.get('/', async (c) => {
  const since = Number(c.req.query('since') ?? 0)
  if (!Number.isSafeInteger(since) || since < 0) {
    return c.json({ error: 'since must be a non-negative integer' }, 400)
  }

  const { results } = await c.env.DB.prepare(
    'SELECT id, body, created_at, updated_at, deleted_at, seq FROM memos WHERE seq > ? ORDER BY seq',
  )
    .bind(since)
    .all<MemoRow>()

  return c.json({
    memos: results.map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    })),
    seq: results.at(-1)?.seq ?? since,
  })
})

// メモを追加・編集する。なければ作り、あれば本文と編集した時刻を上書きする(書いた時刻は最初の値のまま)。
// 同じ内容を何度送っても結果は変わらないため、送信の再試行で重複しない。
// 削除済みのメモは生き返らせない(削除を優先する)
memos.put('/:id', zValidator('param', idParam), zValidator('json', memoInput), async (c) => {
  const { id } = c.req.valid('param')
  const { body, createdAt, updatedAt } = c.req.valid('json')

  // batch は1つのトランザクションで実行される。番号を増やしてから、その番号でメモを保存する
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE counters SET value = value + 1 WHERE name = 'memos_seq'"),
    c.env.DB.prepare(
      `INSERT INTO memos (id, body, created_at, updated_at, deleted_at, seq)
       VALUES (?, ?, ?, ?, NULL, (SELECT value FROM counters WHERE name = 'memos_seq'))
       ON CONFLICT (id) DO UPDATE SET
         body = excluded.body,
         updated_at = excluded.updated_at,
         seq = excluded.seq
       WHERE memos.deleted_at IS NULL`,
    ).bind(id, body, createdAt, updatedAt),
  ])

  return c.body(null, 204)
})

export default memos
