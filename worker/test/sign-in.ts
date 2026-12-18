// サーバの結合テストで、サインインした端末として API を呼ぶための補助
import { env, exports } from "cloudflare:workers";
import { currentBuild } from "./build";

// 送った中身をそのまま、今の版の画面からサインインに送り、応答を返す
export function postSignIn(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return exports.default.fetch("https://meep.test/api/app/auth/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json", ...currentBuild, ...headers },
    body: JSON.stringify(body),
  });
}

// テストのパスフレーズでサインインし、端末トークンの Cookie を、送るときの形(名前=値)で返す
export async function signInCookie(headers: Record<string, string> = {}): Promise<string> {
  const res = await postSignIn({ passphrase: env.PASSPHRASE }, headers);
  if (res.status !== 204) throw new Error(`SignIn failed: ${res.status}`);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("No cookie");
  return cookie;
}
