import { zValidator } from "@hono/zod-validator";
import type { Context, ValidationTargets } from "hono";
import { z, type ZodType } from "zod";
import { IMAGE_TYPES, type MemoImage } from "#shared/image";

// メモとカテゴリの API(画面用・外部用)で共通に使う値の決まり
export const timestamp = z.int().min(0); // ミリ秒
export const idParam = z.object({ id: z.uuid() });
// メモに付けた画像の1枚。幅と高さは1以上の整数(ピクセル)。画面用の受け取りと、外部用の返す形で使う
export const memoImage = z.object({
  id: z.uuid(),
  width: z.int().min(1),
  height: z.int().min(1),
  type: z.enum(IMAGE_TYPES),
}) satisfies z.ZodType<MemoImage>;
// 差分の受け取りで、どの番号より後を返すか(URL で送る)。省くと 0(初めから)
export const since = z.coerce.number().int().min(0).default(0);

// 端末トークン(画面用)・専用トークン(外部用)がない・知らない・期限切れのときの、401 の中身。どちらの API も同じ形で返す
export const UNAUTHORIZED_BODY = { error: "Unauthorized" };

// 正しくない送られ方に、400 と短い文言だけを返し、細かい理由(detail)はサーバの記録に残す。
// Zod のエラーを返すと、その形が API の応答の一部になり、Zod の版が上がるだけで応答が変わるため
// (3 から 4 でも、エラーの種類の名前が変わった)。画面は 400 を状態の番号でしか見ず、理由は動かしている人が記録で読める。
// where は、どこが正しくなかったか(json・param 等。どれか分からなければ request)。detail に、送られてきた値を入れない。
// 記録の文は決まったものにし、送る側が決められるパスは、% の形のまま(c.req.path は戻してしまう)、値として分けて渡す
// (改行や端末の制御文字を送って、記録の見え方を変えられないように)。
// detail は、パス等と同じオブジェクトに入れない(深くなり、手元の端末では、どの項目かが [Array] と略されるため)
export function invalidRequest(c: Context, where: string, detail: unknown) {
  const { pathname } = new URL(c.req.url);
  console.warn("Invalid request", { where, method: c.req.method, path: pathname }, detail);
  return c.json({ error: "Invalid request" }, 400);
}

// 送られてきた値を確かめ、正しくなければ invalidRequest で返す(Zod のエラーを細かい理由として記録に残す)。
// Zod 4 のエラーは送られてきた値を含まず、知らない名前は invalidRequestHook が除くため、パスフレーズや本文が記録に残ることはない
export function validate<Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, invalidRequestHook);
}

// 知らない名前があるというエラー(z.strictObject)は、送る側が決めた名前を keys と文言に含むため、種類と場所だけを残す
function withoutSentNames(issue: z.core.$ZodIssue) {
  return issue.code === "unrecognized_keys" ? { code: issue.code, path: issue.path } : issue;
}

// 確かめた結果を受け、正しくなければ invalidRequest で返す。validate と、外部用の API(v1/。@hono/zod-openapi の defaultHook)で使う
export function invalidRequestHook(
  result:
    | { success: true }
    | { success: false; target: string; error: { issues: z.core.$ZodIssue[] } },
  c: Context,
) {
  if (!result.success)
    return invalidRequest(c, result.target, result.error.issues.map(withoutSentNames));
}
