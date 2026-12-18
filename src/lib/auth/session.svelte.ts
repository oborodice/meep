import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";

// この端末でサインインしたことがあるかを、端末に覚えておく。端末トークンの Cookie は JS から読めない(HttpOnly)ため。
// 覚えていなければ、開いた時点でサインイン画面を出す(サーバの 401 を待つと、その間いつもの画面が一瞬見えるため)。
// 覚えていても、トークンが切れていれば 401 でサインイン画面に切り替わる
const SIGNED_IN_KEY = "meep:signed-in";

// サインインが要るかどうか。サーバが 401 を返したら立て(sync.ts)、サインインし直したら下ろす
let signInRequired = $state(localStorage.getItem(SIGNED_IN_KEY) === null);

// ほかのタブでサインイン・サインアウトして印が変わったら、読み込み直す(サインアウトならサインイン画面に、サインインならメモの画面にする。
// サインアウトしたタブは、端末のデータを消してから印を変えるため、読み込み直した後に、消す前のデータは出ない)
addEventListener("storage", (e) => {
  if (e.key === SIGNED_IN_KEY) location.reload();
});

// 端末に覚えておく印と、サインインが要るかを一緒に変える
function setSignInRequired(value: boolean): void {
  if (value) localStorage.removeItem(SIGNED_IN_KEY);
  else localStorage.setItem(SIGNED_IN_KEY, "1");
  signInRequired = value;
}

// invalid はパスフレーズの誤り、locked は失敗が続いてしばらく受け付けない状態(minutes はあと何分か)、
// outdated はこの画面が古い(409。shared/build.ts)、failed はそれ以外(通信の失敗・サーバの不調等)
export type SignInResult =
  | { kind: "ok" }
  | { kind: "invalid" }
  | { kind: "locked"; minutes: number }
  | { kind: "outdated" }
  | { kind: "failed" };

export const session = {
  get signInRequired(): boolean {
    return signInRequired;
  },

  requireSignIn(): void {
    setSignInRequired(true);
  },

  // パスフレーズでサインインする
  async signIn(passphrase: string): Promise<SignInResult> {
    try {
      const response = await api.signIn(passphrase);
      if (response.ok) {
        setSignInRequired(false);
        return { kind: "ok" };
      }
      if (response.status === 401) return { kind: "invalid" };
      if (response.status === OUTDATED_STATUS) return { kind: "outdated" };
      if (response.status === 429) {
        // サーバが返す残りの秒数(Retry-After)を、分に切り上げる
        const seconds = Number(response.headers.get("retry-after"));
        return { kind: "locked", minutes: Math.max(1, Math.ceil(seconds / 60)) };
      }
      return { kind: "failed" };
    } catch (error) {
      console.error(error);
      return { kind: "failed" };
    }
  },
};
