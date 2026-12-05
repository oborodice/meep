import { env, exports } from 'cloudflare:workers'
import { expect, it } from 'vitest'

// ログインして、端末トークンの Cookie を返す
async function login(): Promise<string> {
  const res = await exports.default.fetch('https://jeep.test/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase: env.PASSPHRASE }),
  })
  expect(res.status).toBe(204)
  const cookie = res.headers.get('set-cookie')
  if (!cookie) throw new Error('No cookie')
  return cookie.split(';')[0]
}

it('送ったメモを、差分の受け取りで受け取れる', async () => {
  const cookie = await login()
  const memo = { id: crypto.randomUUID(), body: 'はじめてのメモ', createdAt: 1, updatedAt: 1 }

  const put = await exports.default.fetch(`https://jeep.test/api/memos/${memo.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ body: memo.body, createdAt: memo.createdAt, updatedAt: memo.updatedAt }),
  })
  expect(put.status).toBe(204)

  const get = await exports.default.fetch('https://jeep.test/api/memos?since=0', { headers: { cookie } })
  expect(get.status).toBe(200)
  expect(await get.json()).toEqual({ memos: [{ ...memo, deletedAt: null }], seq: 1 })
})
