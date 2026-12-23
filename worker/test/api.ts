// サーバの結合テストで、サインインした端末として API を呼ぶための共通の入り口。
// 使うファイルは、頭で beforeAll(signIn) を呼ぶ
import { exports } from "cloudflare:workers";
import { currentBuild } from "./build";
import { signInCookie } from "./sign-in";

let cookie = "";

// サインインして、端末トークンの Cookie を覚える(以後の呼び出しは、どれもサインインした端末から)
export async function signIn(): Promise<void> {
  cookie = await signInCookie();
}

// ほかの端末としてサインインして task を行い、終わったら元の端末に戻す
export async function onOtherDevice(task: () => Promise<void>): Promise<void> {
  const own = cookie;
  await signIn();
  await task();
  cookie = own;
}

// サインインした端末として、今の版の画面から、画面用の API(/api/app の下)を呼ぶ(path は /api/app より後。例: /categories)
export function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://meep.test/api/app${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...currentBuild, ...init.headers },
  });
}

// テストのファイルごとに D1・R2 は分けられるが、ファイルの中のテスト同士は同じものを使う。
// そのため、どのテストも新しい ID を使い、受け取った中から自分の ID だけを見る
export function newId(): string {
  return crypto.randomUUID();
}
