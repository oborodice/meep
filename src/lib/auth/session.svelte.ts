import * as api from "#shared/api";

// この端末でログインしたことがあるかを、端末に覚えておく。端末トークンの Cookie は JS から読めない(HttpOnly)ため。
// 覚えていなければ、開いた時点でログイン画面を出す(サーバーの 401 を待つと、その間いつもの画面が一瞬見えるため)。
// 覚えていても、トークンが切れていれば 401 でログイン画面に切り替わる
const LOGGED_IN_KEY = "jeep:logged-in";

// ログインが要るかどうか。サーバーが 401 を返したら立て(sync.ts)、ログインし直したら下ろす
let loginRequired = $state(localStorage.getItem(LOGGED_IN_KEY) === null);

// 端末に覚えておく印と、ログインが要るかを一緒に変える
function setLoginRequired(value: boolean): void {
  if (value) localStorage.removeItem(LOGGED_IN_KEY);
  else localStorage.setItem(LOGGED_IN_KEY, "1");
  loginRequired = value;
}

// invalid は合言葉の誤り、locked は失敗が続いてしばらく受け付けない状態(minutes はあと何分か)、
// outdated はこの画面が古い(409。shared/build.ts)、failed はそれ以外(通信の失敗・サーバーの不調等)
export type LoginResult =
  | { kind: "ok" }
  | { kind: "invalid" }
  | { kind: "locked"; minutes: number }
  | { kind: "outdated" }
  | { kind: "failed" };

export const session = {
  get loginRequired(): boolean {
    return loginRequired;
  },

  requireLogin(): void {
    setLoginRequired(true);
  },

  // 合言葉でログインする
  async login(passphrase: string): Promise<LoginResult> {
    try {
      const response = await api.login(passphrase);
      if (response.ok) {
        setLoginRequired(false);
        return { kind: "ok" };
      }
      if (response.status === 401) return { kind: "invalid" };
      if (response.status === 409) return { kind: "outdated" };
      if (response.status === 429) {
        // サーバーが返す残りの秒数(Retry-After)を、分に切り上げる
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
