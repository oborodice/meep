// サーバーの結合テストで、ログインした端末として API を呼ぶための共通の入り口。
// 使うファイルは、頭で beforeAll(logIn) を呼ぶ
import { exports } from "cloudflare:workers";
import { currentBuild } from "./build";
import { loginCookie } from "./login";

let cookie = "";

// ログインして、端末トークンの Cookie を覚える(以後の呼び出しは、どれもログインした端末から)
export async function logIn(): Promise<void> {
  cookie = await loginCookie();
}

// ログインした端末として、今の版の画面から、画面用の API(/api/app の下)を呼ぶ(path は /api/app より後。例: /categories)
export function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test/api/app${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...currentBuild, ...init.headers },
  });
}

// テストのファイルごとに D1・R2 は分けられるが、ファイルの中のテスト同士は同じものを使う。
// そのため、どのテストも新しい ID を使い、受け取った中から自分の ID だけを見る
export function newId(): string {
  return crypto.randomUUID();
}
