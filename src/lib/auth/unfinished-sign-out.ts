import { API_TIMEOUT_MS } from "#shared/api";

// サーバにサインアウトを伝えたが、まだ終えていない印(値は、伝え始めた時刻)。サーバの返事を失ったり、消し終える前に画面を閉じたりしても、
// サーバではサインアウトが済んでいたと分かったときに(401)、端末のデータを消せるように(session.svelte.ts)。
// サインインが切れただけなら、この印はなく、データは残る(印がある間の 401 は、切れただけでも見分けられず、消す)
const UNFINISHED_KEY = "meep:signing-out";

// 伝え始めてからこれだけ経って送ったリクエストに、サーバが応えたら、サインアウトは済んでいなかったと見る。
// 画面が待つのをやめた(API_TIMEOUT_MS)後に、サーバに届くこともあるため、その倍にした
export const ARRIVED_AFTER_MS = 2 * API_TIMEOUT_MS;

export const unfinishedSignOut = {
  get exists(): boolean {
    return localStorage.getItem(UNFINISHED_KEY) !== null;
  },

  begin(): void {
    localStorage.setItem(UNFINISHED_KEY, String(Date.now()));
  },

  clear(): void {
    localStorage.removeItem(UNFINISHED_KEY);
  },

  // サーバが、requestedAt に送ったリクエストに、サインインしている端末として応えた。
  // 消さないと、ずっと後にサインインが切れただけでも、データを消してしまう。
  // 印の時刻が今より先なら、付けた後に時計が戻っている。いつ伝え始めたか分からず、これから届くかもしれないため、
  // 消さずに、今伝え始めたことにする(そのままだと、時計が追い付くまで、何に応えても消えない)
  stillSignedIn(requestedAt: number): void {
    const begunAt = Number(localStorage.getItem(UNFINISHED_KEY));
    if (requestedAt >= begunAt + ARRIVED_AFTER_MS) unfinishedSignOut.clear();
    else if (begunAt > Date.now()) unfinishedSignOut.begin();
  },
};
