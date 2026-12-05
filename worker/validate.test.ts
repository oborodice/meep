import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { validate } from './validate'

// 確かめるための小さなアプリ。名前は3文字まで
const app = new Hono().post('/names', validate('json', z.object({ name: z.string().max(3) })), (c) =>
  c.json({ name: c.req.valid('json').name }),
)

function post(body: unknown) {
  return app.request('/names', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('validate', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('正しい値は、確かめた値として次に渡す', async () => {
    const res = await post({ name: 'abc' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'abc' })
  })

  it('正しくない値には、400 と短い文言だけを返す', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const res = await post({ name: 'too long' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid request' })
  })

  it('記録には、どこで何が合わなかったかを残す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await post({ name: 'too long' })
    expect(warn).toHaveBeenCalledOnce()
    const [message, issues] = warn.mock.calls[0]
    expect(message).toBe('Invalid json: POST /names')
    expect(issues).toEqual([expect.objectContaining({ path: ['name'], code: 'too_big' })])
  })

  it('記録には、送られてきた値を残さない(合言葉・本文が残らないように)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await post({ name: 'secret-passphrase' })
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-passphrase')
  })
})
