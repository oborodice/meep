import { exports } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { loginCookie } from './test/login'

let cookie: string

// ログインして、端末トークンの Cookie を覚える
beforeAll(async () => {
  cookie = await loginCookie()
})

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test${path}`, init)
}

describe('エラーの返し方', () => {
  it('知らない URL は 404', async () => {
    const res = await call('/api/nothing', { headers: { cookie } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not Found' })
  })

  it('知らないメソッドも 404', async () => {
    const res = await call('/api/memos', { method: 'POST', headers: { cookie } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not Found' })
  })

  it('ログインしていなければ、値を確かめる前に 401(値が正しくなくても)', async () => {
    const res = await call('/api/memos/not-a-uuid', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body: 1 }),
    })
    expect(res.status).toBe(401)
  })

  it('JSON でも Content-Type が付いていなければ、ほかと同じ形の 400', async () => {
    const res = await call(`/api/memos/${crypto.randomUUID()}`, {
      method: 'PUT',
      headers: { cookie },
      body: JSON.stringify({ body: '本文', createdAt: 1, updatedAt: 1 }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid request' })
  })
})

describe('/api/health', () => {
  it('ログインしなくても 200', async () => {
    const res = await call('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })
})
