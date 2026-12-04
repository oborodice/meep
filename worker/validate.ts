import { zValidator } from '@hono/zod-validator'
import type { ValidationTargets } from 'hono'
import type { ZodType } from 'zod'

// 送られてきた値を確かめる。正しくなければ 400 と短い文言だけを返し、細かい理由はサーバーの記録に残す
// (Zod のエラーをそのまま返すと、項目ごとの理由や ID の正規表現など、API の中の作りが外から見えるため)。
// Zod 4 のエラーは送られてきた値を含まないため、合言葉や本文が記録に残ることはない
export function validate<Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      console.warn(`Invalid ${target}: ${c.req.method} ${c.req.path}`, result.error.issues)
      return c.json({ error: 'Invalid request' }, 400)
    }
  })
}
