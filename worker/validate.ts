import { zValidator } from '@hono/zod-validator'
import type { Context, ValidationTargets } from 'hono'
import type { ZodType } from 'zod'

// 正しくない送られ方に、400 と短い文言だけを返し、細かい理由(detail)はサーバーの記録に残す
// (細かい理由を返すと、項目ごとの理由や ID の正規表現など、API の中の作りが外から見えるため)。
// where は、どこが正しくなかったか(json・param 等。どれか分からなければ request)
export function invalidRequest(c: Context, where: string, detail: unknown) {
  console.warn(`Invalid ${where}: ${c.req.method} ${c.req.path}`, detail)
  return c.json({ error: 'Invalid request' }, 400)
}

// 送られてきた値を確かめ、正しくなければ invalidRequest で返す(Zod のエラーを細かい理由として記録に残す)。
// Zod 4 のエラーは送られてきた値を含まないため、合言葉や本文が記録に残ることはない
export function validate<Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) return invalidRequest(c, target, result.error.issues)
  })
}
