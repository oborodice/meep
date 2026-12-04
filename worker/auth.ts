import { zValidator } from '@hono/zod-validator'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'

// 合言葉でログインした端末に端末トークンを渡し、以後のリクエストはそれで確かめる(docs/auth.md)

const TOKEN_COOKIE = 'jeep_token'
// この期間使わなかった端末は、ログインし直す。使うたびに延びる
const TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000
// 最後に使った時刻は、前回からこれ以上空いたときだけ書き直す(リクエストのたびにD1へ書かないため)
const TOUCH_INTERVAL_MS = 24 * 60 * 60 * 1000
// 端末の一覧で見分けるために残す User-Agent の長さの上限(普通は数百文字)
const USER_AGENT_MAX_LENGTH = 500

const loginInput = z.object({ passphrase: z.string().min(1).max(1000) })

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
}

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// D1 に残す・D1 で探すときの、端末トークンのハッシュ(両方で必ず同じ作り方にする)
async function hashToken(token: string): Promise<string> {
  return toHex(await sha256(token))
}

// 端末トークンを Cookie で渡す。JS から読めず(HttpOnly)、ほかのサイトからのリクエストには付かない(SameSite=Strict)
function setTokenCookie(c: Context<{ Bindings: Env }>, token: string): void {
  setCookie(c, TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/api',
    maxAge: TOKEN_TTL_MS / 1000,
  })
}

const auth = new Hono<{ Bindings: Env }>()

// 合言葉が合えば、端末トークンを作って渡す。D1 にはハッシュだけを残す
auth.post('/login', zValidator('json', loginInput), async (c) => {
  const { passphrase } = c.req.valid('json')
  if (!c.env.PASSPHRASE) throw new Error('PASSPHRASE is not configured')

  // 比べる時間から合言葉を推測されないよう、ハッシュにして長さを揃え、一定時間で比べる
  const [given, expected] = await Promise.all([sha256(passphrase), sha256(c.env.PASSPHRASE)])
  if (!crypto.subtle.timingSafeEqual(given, expected)) {
    return c.json({ error: 'Invalid passphrase' }, 401)
  }

  const token = toHex(crypto.getRandomValues(new Uint8Array(32)))
  const userAgent = (c.req.header('user-agent') ?? '').slice(0, USER_AGENT_MAX_LENGTH)
  const now = Date.now()
  await c.env.DB.prepare(
    `INSERT INTO devices (id, token_hash, user_agent, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), await hashToken(token), userAgent, now, now)
    .run()

  setTokenCookie(c, token)
  return c.body(null, 204)
})

// 端末トークンがない・知らない・期限切れなら 401 を返す(リダイレクトはしない。裏で送っているときに気付けるように)
export const requireDevice: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const token = getCookie(c, TOKEN_COOKIE)
  if (!token) return c.json({ error: 'Unauthorized' }, 401)

  const now = Date.now()
  const device = await c.env.DB.prepare(
    'SELECT id, last_used_at FROM devices WHERE token_hash = ? AND last_used_at > ?',
  )
    .bind(await hashToken(token), now - TOKEN_TTL_MS)
    .first<{ id: string; last_used_at: number }>()
  if (!device) return c.json({ error: 'Unauthorized' }, 401)

  // 使うたびに期限を延ばす(D1 と Cookie の両方)
  if (now - device.last_used_at > TOUCH_INTERVAL_MS) {
    await c.env.DB.prepare('UPDATE devices SET last_used_at = ? WHERE id = ?')
      .bind(now, device.id)
      .run()
    setTokenCookie(c, token)
  }
  await next()
}

export default auth
