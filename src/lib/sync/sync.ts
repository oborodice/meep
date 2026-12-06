import * as api from "#shared/api";
import { applyRemote, getSeq, onQueued } from "#shared/db";
import { memos } from "../memos/memos.svelte";
import { SYNC_TAG, sendAll } from "#shared/send";
import { session } from "../auth/session.svelte";
import { syncStatus } from "./sync-status.svelte";

// 送るのに失敗したら、この間隔を空けて送り直す。失敗が続くたびに倍にし、上限で止める
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
// 画面を開いている間、ほかの端末の変更をこの間隔で受け取る
const PULL_INTERVAL_MS = 30_000;

let sending = false;
let sendAgain = false;
let retryDelay = RETRY_MIN_MS;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let pulling = false;
let pullTimer: ReturnType<typeof setInterval> | undefined;

// 同期を始める。いつ送り、いつ受け取るかは、ここにまとめる。
// 送信待ちは、積んだとき・開いたとき(前に送り損ねた分)・オンラインに戻ったとき・画面に戻ったときに送る。
// 受け取るのは、送り終えたとき(送るのを先にし、自分の変更を先にサーバーへ入れておく)・ウィンドウを選んだとき・
// 画面を開いている間の一定間隔。画面が裏にある間は受け取りを止め、通信と電池を使わない。
// 画面が裏に回るときは、送り残しを Service Worker に任せる(画面を閉じても送れるように)
export function startSync(): void {
  onQueued(() => {
    void syncStatus.refresh();
    void sendOutbox();
    if (document.visibilityState === "hidden") requestBackgroundSync();
  });
  addEventListener("online", () => void sendOutbox());
  // ウィンドウを選んだときも、30秒を待たずに受け取る。ほかのアプリに移っていて、ブラウザに戻ってきたときは、
  // タブは見えたままで visibilitychange が起きないため。タブを切り替えて戻ったときは両方起きるが、受け取りが重なるだけで害はない。
  // ウィンドウを選んだまま(ほかのアプリに移らず)スマホで書いて戻ってきたときは、どちらも起きない
  addEventListener("focus", () => void pull());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      // 裏にある間に Service Worker が送った分を、数え直す
      void syncStatus.refresh();
      void sendOutbox();
      startPolling();
    } else {
      stopPolling();
      requestBackgroundSync();
    }
  });
  void syncStatus.refresh();
  void sendOutbox();
  if (document.visibilityState === "visible") startPolling();
}

// ブラウザに「つながったら送信待ちを送って」と頼む(Background Sync)。
// ブラウザは、画面を閉じた後でも、つながったときに Service Worker を起こして送らせる(sw/sw.ts)。
// 送信待ちが空なら Service Worker は何もしないため、中身を確かめずに頼む。
// 対応していないブラウザ(iPhone・Firefox)と、Service Worker のない開発サーバーでは何もしない(次に開いたときに送る)。
// 許可されていないブラウザ(Brave は既定で拒否)も、対応していないのと同じ扱いにし、エラーを出さない
function requestBackgroundSync(): void {
  if (!("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.ready
    .then((registration) => registration.sync?.register(SYNC_TAG))
    .catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "NotAllowedError"))
        console.error(error);
    });
}

// ログインし直した後に呼ぶ。止めていた送信と受け取りを再開する(送った後に受け取る)
export function resumeSync(): void {
  void sendOutbox();
}

function startPolling(): void {
  stopPolling();
  pullTimer = setInterval(() => void pull(), PULL_INTERVAL_MS);
}

function stopPolling(): void {
  clearInterval(pullTimer);
}

// 送信待ちを全部送る。送っている最中に呼ばれたら、終わった後にもう一度送る
async function sendOutbox(): Promise<void> {
  // ログインが要る間は送らない(送っても 401 になるだけ)。ログインし直したら resumeSync で再開する
  if (session.loginRequired) return;
  if (sending) {
    sendAgain = true;
    return;
  }
  sending = true;
  clearTimeout(retryTimer);
  try {
    do {
      sendAgain = false;
      await sendAll();
    } while (sendAgain);
    retryDelay = RETRY_MIN_MS;
    syncStatus.setFailing(false);
    void pull();
  } catch (error) {
    // ログインが要るときは送り直さない(送信待ちは残したまま、画面でログインを促す)
    if (error instanceof api.UnauthorizedError) return session.requireLogin();
    console.error(error);
    syncStatus.setFailing(true);
    retryTimer = setTimeout(sendOutbox, retryDelay);
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
  } finally {
    sending = false;
    void syncStatus.refresh();
  }
}

// 前回より後にサーバーで変わった分を受け取り、端末と画面に反映する。
// 失敗したら記録だけして、次のきっかけで受け取り直す
async function pull(): Promise<void> {
  // オフラインと分かっているときは、失敗するだけなので受け取らない
  if (pulling || !navigator.onLine || session.loginRequired) return;
  pulling = true;
  try {
    const { memos: remote, seq } = await api.getMemos(await getSeq());
    memos.applyRemote(await applyRemote(remote, seq));
  } catch (error) {
    if (error instanceof api.UnauthorizedError) return session.requireLogin();
    console.error(error);
  } finally {
    pulling = false;
  }
}
