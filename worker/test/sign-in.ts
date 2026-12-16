// サーバーの結合テストで、サインインした端末として API を呼ぶための補助
import { env, exports } from "cloudflare:workers";
import { currentBuild } from "./build";

// テストのパスフレーズでサインインし、端末トークンの Cookie を、送るときの形(名前=値)で返す
export async function signInCookie(headers: Record<string, string> = {}): Promise<string> {
  const res = await exports.default.fetch("https://meep.test/api/app/auth/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json", ...currentBuild, ...headers },
    body: JSON.stringify({ passphrase: env.PASSPHRASE }),
  });
  if (res.status !== 204) throw new Error(`SignIn failed: ${res.status}`);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("No cookie");
  return cookie;
}
