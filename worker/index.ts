import { drizzle } from 'drizzle-orm/d1'
import { Hono } from 'hono'
import auth from './auth'
import type { AppEnv } from './env'
import memos from './memos'

const app = new Hono<AppEnv>().basePath('/api')

// D1 を Drizzle で使えるようにし、各処理に c.var.db で渡す
app.use(async (c, next) => {
  c.set('db', drizzle(c.env.DB))
  await next()
})

app.get('/health', (c) => c.json({ ok: true }))
app.route('/auth', auth)
app.route('/memos', memos)

app.notFound((c) => c.json({ error: 'Not Found' }, 404))

export default app
