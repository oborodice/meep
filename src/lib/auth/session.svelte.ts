import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { MINUTE_MS, SECOND_MS } from "#shared/time";
import { reloadPage } from "../reload";
import { EXPIRED, SIGNED_IN, SIGNED_IN_KEY } from "./signed-in-mark";

// この端末でサインインしたことがあるかを、端末に覚えておく。端末トークンの Cookie は JS から読めない(HttpOnly)ため。
// 覚えていなければ、開いた時点でサインイン画面を出す(サーバの 401 を待つと、その間いつもの画面が一瞬見えるため)。
// 覚えていても、トークンが切れていれば 401 でサインイン画面に切り替わる。
// 401 では印を消さずに EXPIRED にする。消すとサインアウトと見分けられず、使っている途中のほかのタブを読み込み直させるため(書きかけは残っても、カーソル・縮めている画像等は失われる)

// サインインが要るかどうか。サーバが 401 を返したら立て(sync.ts)、サインインし直したら下ろす
let signInRequired = $state(localStorage.getItem(SIGNED_IN_KEY) !== SIGNED_IN);

// ほかのタブでサインインし直したときに呼ぶ(sync.ts が、止めていた同期を再開する)
const signedInElsewhere: (() => void)[] = [];
// ほかのタブでサインインした回数(sign-out.ts が、サーバに伝えた後にサインインし直されたかを見る)
let signInsElsewhere = 0;
// このタブでサインアウトし、読み込み直すのを待っているか(App.svelte が、サインインが切れたのと見分ける)
let signedOutHere = false;

// ほかのタブでサインアウトしたら、読み込み直す(サインアウトしたタブは、端末のデータを消してから印を消すため、
// 読み込み直した後に、消す前のデータは出ない)。初めてサインインしたときも読み込み直す(メモの画面にする)。
// ほかのタブの 401 では何もしない(このタブはまだ使えるかもしれず、要るならこのタブの 401 で切り替わる)。
// 401 の後にほかのタブでサインインし直したら、読み込み直さずにメモの画面に戻す(使っている途中のままにするため)
addEventListener("storage", (e) => {
  if (e.key !== SIGNED_IN_KEY || e.newValue === EXPIRED) return;
  if (e.newValue === SIGNED_IN) signInsElsewhere++;
  if (e.oldValue === EXPIRED && e.newValue === SIGNED_IN) {
    if (!signInRequired) return;
    signInRequired = false;
    for (const listener of signedInElsewhere) listener();
    return;
  }
  reloadPage();
});

// 端末に覚えておく印と、サインインが要るかを一緒に変える
function setSignInRequired(value: boolean): void {
  localStorage.setItem(SIGNED_IN_KEY, value ? EXPIRED : SIGNED_IN);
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

// サーバが、失敗が続いたために断ったか(429 でも、Cloudflare の返したものなら違う)。本文が JSON でなければ投げる
async function isLocked(response: Response): Promise<boolean> {
  return response.status === 429 && (await response.json()).error === api.SIGN_IN_LOCKED_BODY.error;
}

export const session = {
  get signInRequired(): boolean {
    return signInRequired;
  },

  requireSignIn(): void {
    setSignInRequired(true);
  },

  // サインアウトした。印を消し、ほかのタブに読み込み直させる(端末のデータを消した後に呼ぶ)
  signedOut(): void {
    localStorage.removeItem(SIGNED_IN_KEY);
    signedOutHere = true;
    signInRequired = true;
  },

  get signInsElsewhere(): number {
    return signInsElsewhere;
  },

  get signedOutHere(): boolean {
    return signedOutHere;
  },

  onSignedInElsewhere(listener: () => void): void {
    signedInElsewhere.push(listener);
  },

  async signIn(passphrase: string): Promise<SignInResult> {
    try {
      const response = await api.signIn(passphrase);
      if (response.ok) {
        setSignInRequired(false);
        return { kind: "ok" };
      }
      if (response.status === 401) return { kind: "invalid" };
      if (response.status === OUTDATED_STATUS) return { kind: "outdated" };
      if (await isLocked(response)) {
        // サーバが返す残りの秒数(Retry-After)を、分に切り上げる
        const lockedMs = Number(response.headers.get("retry-after")) * SECOND_MS;
        return { kind: "locked", minutes: Math.max(1, Math.ceil(lockedMs / MINUTE_MS)) };
      }
      return { kind: "failed" };
    } catch (error) {
      console.error(error);
      return { kind: "failed" };
    }
  },
};
