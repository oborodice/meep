import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'
import { MAX_BODY_LENGTH } from '../src/lib/memo'
import { requireDevice } from './auth'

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
const sinceQuery = z.object({ since: z.coerce.number().int().min(0).default(0) })
const memoInput = z.object({
  body: z.string().max(MAX_BODY_LENGTH),
  createdAt: timestamp,
  updatedAt: timestamp,
})

// 変更のたびに、番号を1つ増やしてから書き込む(1つのトランザクション)。
// statement の中では、増やした番号を CURRENT_SEQ で読む
const CURRENT_SEQ = "(SELECT value FROM counters WHERE name = 'memos_seq')"

function withNextSeq(db: D1Database, statement: D1PreparedStatement) {
  return db.batch([
    db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'memos_seq'"),
    statement,
  ])
}

const memos = new Hono<{ Bindings: Env }>()

// メモは、ログインした端末からだけ読み書きできる
memos.use(requireDevice)

// since より後に変わったメモを返す(削除したメモも含む)。since を省くと全件。
// 返す seq は、次に取得するときの since に使う
memos.get('/', zValidator('query', sinceQuery), async (c) => {
  const { since } = c.req.valid('query')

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

  await withNextSeq(
    c.env.DB,
    c.env.DB.prepare(
      `INSERT INTO memos (id, body, created_at, updated_at, deleted_at, seq)
       VALUES (?, ?, ?, ?, NULL, ${CURRENT_SEQ})
       ON CONFLICT (id) DO UPDATE SET
         body = excluded.body,
         updated_at = excluded.updated_at,
         seq = excluded.seq
       WHERE memos.deleted_at IS NULL`,
    ).bind(id, body, createdAt, updatedAt),
  )

  return c.body(null, 204)
})

// メモを削除する。削除の印(deleted_at)を付けて残し、削除もほかの端末に差分として伝える(論理削除)。
// すでに削除済みのメモ・サーバーにないメモには何もしない(同じ削除を何度送っても結果は変わらない)
memos.delete('/:id', zValidator('param', idParam), async (c) => {
  const { id } = c.req.valid('param')

  await withNextSeq(
    c.env.DB,
    c.env.DB.prepare(
      `UPDATE memos SET deleted_at = ?, seq = ${CURRENT_SEQ}
       WHERE id = ? AND deleted_at IS NULL`,
    ).bind(Date.now(), id),
  )

  return c.body(null, 204)
})

export default memos
