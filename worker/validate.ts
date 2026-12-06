import { zValidator } from "@hono/zod-validator";
import type { Context, ValidationTargets } from "hono";
import { z, type ZodType } from "zod";

// メモとカテゴリの API で共通に使う値の決まり
export const timestamp = z.int().min(0); // ミリ秒
export const idParam = z.object({ id: z.uuid() });
// 差分の受け取りの since。省くと 0(全件)
export const sinceQuery = z.object({ since: z.coerce.number().int().min(0).default(0) });

// 正しくない送られ方に、400 と短い文言だけを返し、細かい理由(detail)はサーバーの記録に残す。
// Zod のエラーを返すと、その形が API の応答の一部になり、Zod の版が上がるだけで応答が変わるため
// (3 から 4 でも、エラーの種類の名前が変わった)。画面は 400 を状態の番号でしか見ず、理由は動かしている人が記録で読める。
// where は、どこが正しくなかったか(json・param 等。どれか分からなければ request)
export function invalidRequest(c: Context, where: string, detail: unknown) {
  console.warn(`Invalid ${where}: ${c.req.method} ${c.req.path}`, detail);
  return c.json({ error: "Invalid request" }, 400);
}

// 送られてきた値を確かめ、正しくなければ invalidRequest で返す(Zod のエラーを細かい理由として記録に残す)。
// Zod 4 のエラーは送られてきた値を含まないため、合言葉や本文が記録に残ることはない
export function validate<Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) return invalidRequest(c, target, result.error.issues);
  });
}
