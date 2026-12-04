import { Hono } from 'hono'

type MemoRow = {
  id: string
  body: string
  created_at: number
  updated_at: number
  deleted_at: number | null
  seq: number
}

const app = new Hono<{ Bindings: Env }>().basePath('/api')

app.get('/health', (c) => c.json({ ok: true }))

// since より後に変わったメモを返す(削除したメモも含む)。since を省くと全件。
// 返す seq は、次に取得するときの since に使う
app.get('/memos', async (c) => {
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

app.notFound((c) => c.json({ error: 'Not Found' }, 404))

export default app
