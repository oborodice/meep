// サーバーの結合テストで、ログインした端末として API を呼ぶための補助
import { env, exports } from "cloudflare:workers";
import { currentBuild } from "./build";

// テストの合言葉でログインし、端末トークンの Cookie を、送るときの形(名前=値)で返す
export async function loginCookie(headers: Record<string, string> = {}): Promise<string> {
  const res = await exports.default.fetch("https://jeep.test/api/app/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...currentBuild, ...headers },
    body: JSON.stringify({ passphrase: env.PASSPHRASE }),
  });
  if (res.status !== 204) throw new Error(`Login failed: ${res.status}`);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("No cookie");
  return cookie;
}
