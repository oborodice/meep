import { Hono } from 'hono'
import auth from './auth'
import memos from './memos'

const app = new Hono<{ Bindings: Env }>().basePath('/api')

app.get('/health', (c) => c.json({ ok: true }))
app.route('/auth', auth)
app.route('/memos', memos)

app.notFound((c) => c.json({ error: 'Not Found' }, 404))

export default app
