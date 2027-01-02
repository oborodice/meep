import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { closeAfterSignOut, deleteDatabase } from "#shared/db";
import { isPassphraseTooLong } from "#shared/passphrase";
import { MINUTE_MS, SECOND_MS } from "#shared/time";
import { reloadPage } from "../reload";
import { EXPIRED, SIGNED_IN, SIGNED_IN_KEY } from "./signed-in-mark";
import { unfinishedSignOut } from "./unfinished-sign-out";

// この端末でサインインしたことがあるかを、端末に覚えておく。端末トークンの Cookie は JS から読めない(HttpOnly)ため。
// 覚えていなければ、開いた時点でサインイン画面を出す(サーバの 401 を待つと、その間いつもの画面が一瞬見えるため)。
// 覚えていても、トークンが切れていれば 401 でサインイン画面に切り替わる。
// 401 では印を消さずに EXPIRED にする。消すとサインアウトと見分けられず、使っている途中のほかのタブを読み込み直させるため(書きかけは残っても、カーソル・添付している途中の画像等は失われる)

// サインインが要るかどうか。サーバが 401 を返したら立て(sync.ts)、サインインし直したら下ろす
let signInRequired = $state(localStorage.getItem(SIGNED_IN_KEY) !== SIGNED_IN);

// サインイン画面を出している間に、ほかのタブでサインインしたときに呼ぶ(sync.ts が、止めていた同期を再開する)
const signedInElsewhere: (() => void)[] = [];
// サインインが要らなくなったのが、ほかのタブのサインインのためか(App.svelte が、戻った画面で選ぶ所を決める)
let signedInByOtherTab = false;
// このタブでサインアウトしている最中か(sign-out.ts が変え、その間は App.svelte が画面を使えなくする)
let signingOut = $state(false);
// サーバではサインアウトが済み、端末のデータを消して、画面が読み込み直されるのを待っているか(その間も、App.svelte が画面を使えなくする)
let finishingSignOut = $state(false);

// ほかのタブでサインアウトしたら、読み込み直す(サインアウトしたタブは、端末のデータを消してから印を消すため、
// 読み込み直した後に、消す前のデータは出ない)。
// ほかのタブの 401 では何もしない(このタブはまだ使えるかもしれず、要るならこのタブの 401 で切り替わる)。
// サインイン画面を出している間に、ほかのタブでサインインしたら、読み込み直さずにメモの画面にする
// (401 の前に使っていた途中のままにし、サインアウトの後・初めてのときも、ここで打っていたパスフレーズの続きが、
// 開き直した画面の書く欄に入らないように)
addEventListener("storage", (e) => {
  if (e.key !== SIGNED_IN_KEY || e.newValue === EXPIRED) return;
  if (e.newValue !== SIGNED_IN) {
    closeAfterSignOut();
    reloadPage();
    return;
  }
  if (!signInRequired) return;
  signedInByOtherTab = true;
  signInRequired = false;
  for (const listener of signedInElsewhere) listener();
});

// 端末に覚えておく印と、サインインが要るかを一緒に変える
function setSignInRequired(value: boolean): void {
  // サインインし直したら、前のサインアウトの続きはしない(その後にサインインが切れても、データを残す)
  if (!value) unfinishedSignOut.clear();
  localStorage.setItem(SIGNED_IN_KEY, value ? EXPIRED : SIGNED_IN);
  signInRequired = value;
}

// サーバではサインアウトが済んだ後に、端末のデータを全部消し、画面を読み込み直す。
// 先に印を EXPIRED にするのは、途中で画面を閉じても、次に開いたときに、メモを見せずに続けるため(finishIfSignedOut)。
// 消せなければ、サインイン画面にする(次に開いたときに、また消す。サインインし直したら、データは残す)
async function finishSignOut(): Promise<void> {
  finishingSignOut = true;
  localStorage.setItem(SIGNED_IN_KEY, EXPIRED);
  try {
    await deleteDatabase();
    unfinishedSignOut.clear();
    // ほかのタブは、この印が消えたのを見て読み込み直す
    localStorage.removeItem(SIGNED_IN_KEY);
    reloadPage();
  } catch (error) {
    console.error(error);
    signingOut = false;
    finishingSignOut = false;
  }
  signInRequired = true;
}

// サインインが要り、サインアウトを終えていない印があれば、サーバではサインアウトが済んでいるため、続ける
function finishIfSignedOut(): void {
  if (signInRequired && unfinishedSignOut.exists) void finishSignOut();
}

// invalid はパスフレーズの誤り、locked は失敗が続いてしばらく受け付けない状態(minutes はあと何分か)、
// outdated はこの画面が古い(409。shared/build.ts)、failed はそれ以外(通信の失敗・サーバの不調等)
export type SignInResult =
  | { kind: "ok" }
  | { kind: "invalid" }
  | { kind: "locked"; minutes: number }
  | { kind: "outdated" }
  | { kind: "failed" };

// サーバが、パスフレーズが長すぎるために断ったか(ずっと長ければ、中身を読まずに 413 を返す)。
// 長さも見るのは、ほかの理由の 400・413(途中の何かが返すもの等)と見分けるため
function isRefusedForLength(response: Response, passphrase: string): boolean {
  return [400, 413].includes(response.status) && isPassphraseTooLong(passphrase);
}

// サーバが、失敗が続いたために断ったか(429 でも、Cloudflare の返したものなら違う)。本文が JSON でなければ投げる
async function isLocked(response: Response): Promise<boolean> {
  return response.status === 429 && (await response.json()).error === api.SIGN_IN_LOCKED_BODY.error;
}

export const session = {
  get signInRequired(): boolean {
    return signInRequired;
  },

  // サーバが 401 を返した。サインアウトの最中なら、やめさせる(サインインが切れただけのため、データを残す。sign-out.ts)。
  // サーバに伝えたサインアウトがあれば、それが済んでいたと分かったため、終える
  requireSignIn(): void {
    signingOut = false;
    setSignInRequired(true);
    finishIfSignedOut();
  },

  finishSignOut,

  // アプリを始めるときに呼ぶ(start.ts)
  finishIfSignedOut,

  get signingOut(): boolean {
    return signingOut;
  },

  set signingOut(value: boolean) {
    signingOut = value;
  },

  get finishingSignOut(): boolean {
    return finishingSignOut;
  },

  get signedInByOtherTab(): boolean {
    return signedInByOtherTab;
  },

  onSignedInElsewhere(listener: () => void): void {
    signedInElsewhere.push(listener);
  },

  async signIn(passphrase: string): Promise<SignInResult> {
    try {
      const response = await api.signIn(passphrase);
      if (response.ok) {
        signedInByOtherTab = false;
        setSignInRequired(false);
        return { kind: "ok" };
      }
      if (response.status === 401 || isRefusedForLength(response, passphrase))
        return { kind: "invalid" };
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
