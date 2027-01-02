import * as api from "#shared/api";
import {
  applyRemoteMemos,
  applyRemoteCategories,
  getSeq,
  isClosed,
  onQueued,
  onWriteFailed,
  onYielded,
  type SyncedStore,
} from "#shared/db";
import { categories } from "../categories/categories.svelte";
import { LoadedImage } from "../images/loaded-image.svelte";
import { memos } from "../memos/memos.svelte";
import { onSendResult, sendQueued } from "#shared/send";
import { MINUTE_MS, SECOND_MS } from "#shared/time";
import { session } from "../auth/session.svelte";
import { unfinishedSignOut } from "../auth/unfinished-sign-out";
import { onFailedWritesChanged } from "../storage/edit-locks";
import { sendLeftOnClosing, requestBackgroundSync } from "./after-closing";
import { holdsSendLock, inSendLock } from "./send-lock";
import { syncStatus, type SyncOutcome } from "./sync-status.svelte";

// 送るのに失敗したら、この間隔を空けて送り直す。失敗が続くたびに倍にし、上限で止める
const RETRY_MIN_MS = 5 * SECOND_MS;
const RETRY_MAX_MS = 5 * MINUTE_MS;
// 画面を開いている間、ほかの端末の変更をこの間隔で受け取る。見ているだけで操作しない端末にも、数秒で出るように。
// 1回に1リクエストを送るため、一日中表に出すと1台で1日に約1.7万で、Workers の無料枠(1日10万)に5台まで収まる(6台では超える)
export const PULL_INTERVAL_MS = 5 * SECOND_MS;
// 表にある間、読めなかった画像の読み直しを、この間隔で頼む。一定間隔の受け取りはタブのうち1つだけが行い、
// 画像が届いたことはほかのタブに知らされないため、表にあるどのタブでも頼む
// (受け取るたびに頼むと、読めない画像1枚ごとに、リクエストが1つずつ増えるため、受け取りより長くする)
export const IMAGE_RETRY_MS = 30 * SECOND_MS;
export const POLL_LOCK = "meep-poll";
// 積んでからこれだけたっても送れていなければ(遅い回線・ほかのタブが送っている最中)、送れていないと数える。
// 操作の流れが途切れずに待てるとされる長さ(https://www.nngroup.com/articles/response-times-3-important-limits/)
export const COUNT_DELAY_MS = SECOND_MS;

// 受け取った結果。page: 1ページ受け取れ、まだ続きがある、notStored: 届いたが、端末に書けなかった。利用者の操作を待つ失敗(サインインが要る・画面が古い)は含めない
type ReceiveResult = "received" | "page" | "failed" | "notStored";
// 受け取った結果を、ほかのタブに知らせる通り道。一定間隔の受け取りはタブのうち1つだけが行うため、知らせないと、ほかのタブは、
// 受け取れていないことにも、また受け取れたことにも気付かない。自分が送った知らせは自分には届かない
const receiveResults = new BroadcastChannel("meep-receive-result");

// 送っている最中の処理(終わるまで待てるように持つ)
let sending: Promise<boolean> | undefined;
let sendAgain = false;
let retryDelay = RETRY_MIN_MS;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
// 受け取りの最中の処理(終わるまで待てるように持つ)
let pulling: Promise<boolean> | undefined;
let pullTimer: ReturnType<typeof setInterval> | undefined;
let imageTimer: ReturnType<typeof setInterval> | undefined;
let failingTimer: ReturnType<typeof setInterval> | undefined;
// 次に受け取れたときに、読めなかった画像の読み直しを頼むか
let retryImagesOnPull = false;
// 一定間隔の受け取りをやめるときに、ロックを手放す(待っている間なら、待つのをやめる)
let pollStop: AbortController | undefined;
// 止めているか(pauseSync。サインアウトの間)
let stopped = false;

// 同期を始める。いつ送り、いつ受け取るかは、ここにまとめる。
// 送信待ちは、積んだとき・開いたとき(前に送り損ねた分)・オンラインに戻ったとき・画面に戻ったとき・
// 同期ボタンを押したとき(syncNow)に送る。
// 受け取るのは、送り終えたとき(送るのを先にし、自分の変更を先にサーバへ入れておく)・ウィンドウを選んだとき・
// 同期ボタンを押したとき・画面を開いている間の一定間隔(表のタブのうち1つだけ)。画面が裏にある間は受け取りを始めず、通信と電池を使わない
// (始めた受け取りは、何ページに分かれていても、裏に回っても終わりまで続ける。初めての受け取りの途中でほかのアプリに移っても、戻ったら揃っているように)。
// 画面が裏に回るとき・閉じるときは、送り残しを Service Worker に任せる(after-closing.ts)。
// 端末への保存に失敗したら、知らせを出す(書けなかったメモ・カテゴリを書き直せたら消す。画像は書き直さないため、次に何かを保存できたら消す)。新しい版に端末の保存を譲ったら、画面が古いことにする
// (その後は保存できないため、書くのを止めて更新を促す。サーバの 409 を待つと、その間に打った内容が消える)
export function startSync(): void {
  onFailedWritesChanged((failing) => syncStatus.setWritesFailing(failing));
  onWriteFailed((store) => {
    if (store === "images") syncStatus.setImageSaveFailed(true);
  });
  onYielded(markOutdated);
  session.onSignedInElsewhere(resumeSync);
  onQueued(() => {
    syncStatus.setImageSaveFailed(false);
    // すぐに送れるなら、その後(runSend・requestSend)にだけ数え直すよう、少し待って数える。先に数えると、
    // 送れない画像がある間、文字だけのメモを直すたびに、送れていない印と件数が、出てはすぐ消える
    if (sending || paused()) void syncStatus.refresh();
    else setTimeout(() => void syncStatus.refresh(), COUNT_DELAY_MS);
    void requestSend();
    if (document.visibilityState === "hidden") requestBackgroundSync();
  });
  // ほかのタブ・Service Worker が送ったら、未送信の印と知らせを、このタブでも合わせる。失敗なら、このタブでも送り直しを予約する
  // (送ったタブが閉じても、「自動で再送信しています」のとおりになるように)。裏にある間は予約しない(表に戻ったときに送る)。
  // 送れていれば、このタブの予約は要らない
  onSendResult((failed) => {
    syncStatus.setFailing(failed);
    void syncStatus.refresh();
    if (!failed) resetRetry();
    else if (document.visibilityState === "visible") retryLater();
  });
  receiveResults.addEventListener("message", ({ data }: MessageEvent<ReceiveResult>) => {
    // 初めての受け取りをほかのタブが終えたときは、このタブがメモを読み終えるまで入れない(次の受け取りで入る)。
    // 先に入れると、もう受け取ったのに「メモを受け取っています。」が一瞬出るため
    if (data !== "received" || memos.received) showReceiveResult(data);
  });
  addEventListener("online", () => void requestSend());
  // オフラインの間に閉じても、つながったら送れるように、先に頼んでおく
  addEventListener("offline", requestBackgroundSync);
  if (!navigator.onLine) requestBackgroundSync();
  // 閉じるときは、保存し終えていない文字も Service Worker に任せる。送れない間・サインアウトの間は任せない
  sendLeftOnClosing(() => !paused());
  // ウィンドウを選んだときも、PULL_INTERVAL_MS を待たずに受け取る。ほかのアプリに移っていて、ブラウザに戻ってきたときは、
  // タブは見えたままで visibilitychange が起きないため。タブを切り替えて戻ったときは両方起きるが、受け取りが重なるだけで害はない。
  // ウィンドウを選んだまま(ほかのアプリに移らず)スマホで書いて戻ってきたときは、どちらも起きない
  addEventListener("focus", () => void pull());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      // 裏にある間にほかで送った分のうち、知らせ(onSendResult)が来ないもの(途中で 401・409 になった・まだ画像を送っている)を、数え直す
      void syncStatus.refresh();
      void requestSend();
    } else {
      requestBackgroundSync();
    }
    updatePolling();
  });
  void syncStatus.refresh();
  void requestSend();
  updatePolling();
}

// サインインし直した後・サインアウトをやめた後に呼ぶ。止めていた送信と受け取りを再開する(送った後に受け取る)
export function resumeSync(): void {
  stopped = false;
  updatePolling();
  void requestSend();
}

// 送ることも受け取ることも止め、このタブが送るロックを持っていれば、手放すまで待つ(サインアウトで端末のデータを消す前に呼ぶ。
// 消した後に、受け取ったものが書き戻されないように)。待つのは、今の画像か1ページの受け取りの終わりまで。画像を待たないものは、残りも全部送り終える。
// ロックの順番を待っているだけなら待たない(ほかのタブ・Service Worker が、何枚もの画像を送っていることがあるため)。取れても、何もしない。
// resumeSync で再開する
export async function pauseSync(): Promise<void> {
  stopped = true;
  updatePolling();
  // もう片方は、ほかのタブ等の後ろで順番を待っていることがあるため、先に終わるほうだけを待つ。
  // 受け取りの終わり(ロックを放した後)に、送るほうが取っていることもあるため、終わるたびに確かめる
  while (holdsSendLock()) await Promise.race([sending, pulling].filter(Boolean));
}

// 同期ボタンから呼ぶ。送信待ちを送り、終わったら受け取る。どうなったかを返す。
// 受け取りの最中なら、送るのはその受け取りが終わるのを待つ(同じロックのため)。そのため、送り終えた後の受け取りは、
// 押した後に始まった新しい受け取りになる(押す前に始まった受け取りの中身には、押す直前のほかの端末の変更が入っていないかもしれない)
// メモが何ページにも分かれている受け取りの最中なら、今のページの後に送り、続きのページの終わりを待つ(続きは、押した後に受け取る)
export async function syncNow(): Promise<SyncOutcome> {
  if (!(await requestSend())) return "notSent";
  return (await pull()) ? "done" : "notReceived";
}

// 画面が古いことにする。古い間は受け取らないため、一定間隔の受け取りのロックも一緒に手放す
export function markOutdated(): void {
  syncStatus.setOutdated();
  updatePolling();
}

// 一定間隔の受け取りは、表にあり、受け取れる間だけ受け持つ。画面が古い間・止めている間は、表にあっても手放す
// (受け取らないのにロックを持ち続けると、ほかの表のタブが代われないため)
function updatePolling(): void {
  if (document.visibilityState === "visible" && !paused()) startPolling();
  else stopPolling();
}

// 一定間隔で受け取るのは、表にあるタブのうち、ロックを持つ1つだけにする。受け取った番号は端末で1つのため、
// ほかのタブが受け取っても何も来ず、リクエストが増えるだけ。持つタブが裏に回る・閉じると、待っていたタブが代わる。
// 読めなかった画像の読み直し(IMAGE_RETRY_MS)と、受け取れていない長さを数えるのは、ロックを待っているタブでも行う
function startPolling(): void {
  stopPolling();
  // オフラインでも、受け取りが失敗している間(サーバの 500 等)でも頼む。ほかのタブが読んで端末に残した画像は、通信せずに読めるため
  imageTimer = setInterval(() => LoadedImage.retryFailed(), IMAGE_RETRY_MS);
  failingTimer = setInterval(() => {
    // 初めての受け取りの間は数えない(別の知らせ(first-receipt.svelte.ts)が出ていて、受け取り終えたとたんに、こちらが一瞬出るため)
    if (memos.received) syncStatus.addReceiveFailingTime(PULL_INTERVAL_MS);
  }, PULL_INTERVAL_MS);
  const stop = new AbortController();
  pollStop = stop;
  navigator.locks
    .request(POLL_LOCK, { signal: stop.signal }, () => {
      // 取れてから呼ばれるまでの間にやめていたら、すぐ手放す。仕様(Web Locks)では、ブラウザがそうして、ここを呼ばない
      // (Chromium と Node.js で確かめた)ため、テストでは通らない。確かめていないブラウザが呼んだときの備えに残す
      // (持ち続けると、ほかの表のタブが代われないため)
      if (stop.signal.aborted) return;
      pullTimer = setInterval(() => void poll(), PULL_INTERVAL_MS);
      return new Promise<void>((resolve) => stop.signal.addEventListener("abort", () => resolve()));
    })
    .catch((error: unknown) => {
      // 待っている間にやめたとき(裏に回った)は、何もしない
      if (!stop.signal.aborted) console.error(error);
    });
}

function stopPolling(): void {
  pollStop?.abort();
  clearInterval(pullTimer);
  clearInterval(imageTimer);
  clearInterval(failingTimer);
}

// 送ることも受け取ることもしない間か。サインインが要る間(送っても 401 になるだけ。サインインし直したら resumeSync で再開する)と、
// 画面が古い間(送っても 409 になるだけ。更新して新しい版になったら送る)と、止めている間(pauseSync)
function paused(): boolean {
  return session.signInRequired || syncStatus.outdated || stopped;
}

// 送信待ちを全部送り、送れたかを返す。送っている最中に呼ばれたら、終わった後にもう一度送り、その終わりを待つ
function requestSend(): Promise<boolean> {
  if (paused()) return Promise.resolve(false);
  if (sending) {
    sendAgain = true;
    return sending;
  }
  sending = runSend().finally(() => {
    sending = undefined;
    void syncStatus.refresh();
  });
  return sending;
}

// 送信待ちを、送っている間の積み直しがなくなるまで送る。送れたら受け取り、失敗したら送り直しを予約する
async function runSend(): Promise<boolean> {
  cancelRetry();
  try {
    do {
      sendAgain = false;
      await inSendLock(async () => {
        if (stopped) return;
        await sendQueued(() => {
          // 画像を送り終えるのを待たずに数え直す(送れたメモに、送れていない印を何分も残さないように)
          void syncStatus.refresh();
          return !stopped;
        });
      });
    } while (sendAgain && !stopped);
    // 残りは、再開したときに送る(resumeSync)
    if (stopped) return false;
    resetRetry();
    syncStatus.setFailing(false);
    void pull();
    return true;
  } catch (error) {
    // サインインが要る・画面が古いときは、送り直しても送れないため送り直さない(送信待ちは残す)
    if (askUser(error)) return false;
    console.error(error);
    syncStatus.setFailing(true);
    // 送り直す前に閉じても、後で送れるように
    requestBackgroundSync();
    retryLater();
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
    return false;
  }
}

function cancelRetry(): void {
  clearTimeout(retryTimer);
  retryTimer = undefined;
}

// 送れたので、予約をやめ、次に失敗したときの間隔を初めに戻す
function resetRetry(): void {
  cancelRetry();
  retryDelay = RETRY_MIN_MS;
}

// 送り直しを予約する。もう予約していれば、そのままにする
function retryLater(): void {
  retryTimer ??= setTimeout(() => {
    retryTimer = undefined;
    void requestSend();
  }, retryDelay);
}

// 一定間隔(poll)以外のきっかけで受け取る。受け取れたら、IMAGE_RETRY_MS を待たずに、読めなかった画像の読み直しを頼む
// (受け取りの最中なら、その終わりに頼む)
function pull(): Promise<boolean> {
  retryImagesOnPull = true;
  return poll();
}

// 前回より後にサーバで変わった分を受け取り、端末と画面に反映し、受け取れたかを返す。
// 受け取りの最中なら、重ねずにその終わりを待つ。失敗したら記録して(端末に書けなかった・初めての受け取りができなかった・長く受け取れていないときは知らせる)、次のきっかけで受け取り直す
function poll(): Promise<boolean> {
  // オフラインと分かっているときは、失敗するだけなので受け取らない
  if (!navigator.onLine || paused()) return Promise.resolve(false);
  if (!pulling) {
    syncStatus.setReceiving(true);
    pulling = receive().finally(() => {
      pulling = undefined;
      syncStatus.setReceiving(false);
    });
  }
  return pulling;
}

// 送っている最中なら、送り終えるのを待ってから受け取る(先に受け取っても、送り終えた後にもう一度受け取ることになるため)。
// 受け取りは、端末全体で送ることと重ねない(inSendLock。1ページを受け取っている間は、ほかのタブ・Service Worker も送らずに待つ)。
// 受け取りの途中で送り終えると、送る前の古い中身で、送ったばかりのものを上書きしてしまうため
async function receive(): Promise<boolean> {
  try {
    await sending;
    if (!(await receivePages())) return false;
    await takeUpUnsaved();
    // 残した本文を重ねた後に外す(重ねていない本文がある間は、外すのを待つため、先に呼ぶと、次に受け取るまで画像が残る)
    await memos.finishRemoval();
    announceReceiveResult("received");
    // 受け取れたなら、読めなかった画像も読めるかもしれない(ほかの端末から届いた・オンラインに戻った・サインインし直した)
    if (retryImagesOnPull) {
      retryImagesOnPull = false;
      LoadedImage.retryFailed();
    }
    return true;
  } catch (error) {
    if (!askUser(error)) {
      console.error(error);
      announceReceiveResult("failed");
    }
    return false;
  }
}

// 受け取った結果を、このタブの同期の状態に入れる。ほかのタブが受け取った結果も入る(受け取ったものと番号は、端末で1つのため)
function showReceiveResult(result: ReceiveResult): void {
  switch (result) {
    case "received":
      syncStatus.received();
      return syncStatus.setReceiveFailing(false);
    case "page":
      return syncStatus.setReceiveFailing(false);
    case "notStored":
      // この後に "failed" も知らせる(receive)
      return syncStatus.setReceiveSaveFailed();
    case "failed":
      return syncStatus.setReceiveFailing(true);
    default:
      result satisfies never;
  }
}

// 受け取った結果を、このタブに入れ、ほかのタブにも知らせる。端末の保存を譲った後(新しい版・サインアウト)の失敗は、このタブだけのことのため知らせない
function announceReceiveResult(result: ReceiveResult): void {
  showReceiveResult(result);
  if (!isClosed()) receiveResults.postMessage(result);
}

// 閉じたタブが保存し終えずに残した文字を、受け取り終えた後に重ねる(take-up-just-typed.ts)。空にして離れたまま消し終えなかったメモも、
// ここで消す(memos.svelte.ts の takeUpUnsaved)。受け取れない間は、どちらも残しておく
// (重ねて送ると、ほかの端末で直した新しい文字を戻すかもしれないため)
async function takeUpUnsaved(): Promise<void> {
  try {
    await Promise.all([categories.takeUpUnsaved(), memos.takeUpUnsaved()]);
  } catch (error) {
    // 残した文字は端末にあるため、次に受け取った後に重ねる
    console.error(error);
  }
}

// 続きがなくなるまで1ページずつ受け取り、最後まで受け取れたかを返す(途中で止められたら false)
async function receivePages(): Promise<boolean> {
  let more: boolean | undefined = true;
  // ロックはページごとに取り直す(受け取りが長くかかっても、その間に書いたメモを送れるように)
  while (more && !stopped) more = await inSendLock(receiveNextPage);
  return more === false;
}

// 次の1ページを受け取り、続きがあるかを返す(止めている間は、受け取らずに undefined)。
// 途中で終えるなら(切れた・止めた)、取っておいたメモを、ロックを放す前に出す(最後のページの後なら、applyReceived が出し終えている)。放した後に出すと、
// 同期ボタンの送る処理が先に済み、押す前に始まったこの受け取りを待つだけになるため(syncNow)
async function receiveNextPage(): Promise<boolean | undefined> {
  let more: boolean | undefined;
  try {
    if (!paused()) more = await receivePage();
    return more;
  } finally {
    // 出せなくても、元の失敗を隠さないように、投げない(次の受け取りで出す)
    if (!more || stopped) await memos.showUnshown().catch((error: unknown) => console.error(error));
  }
}

// 受け取っている間に、端末のデータベースが消されたか(開き直すと空になり、受け取った番号が戻る)。
// そのまま書くと、その番号より前のものを、二度と受け取らなくなるため、捨てて初めから受け取り直す
async function wasCleared(store: SyncedStore, since: number): Promise<boolean> {
  return (await getSeq(store)) < since;
}

// カテゴリとメモの1ページを受け取り、端末と画面に反映し、続きがあるかを返す。
// カテゴリを先に反映する(作られたばかりのカテゴリに入ったメモが、カテゴリより先に出ないように)。
async function receivePage(): Promise<boolean> {
  const [categoriesSince, memosSince] = await Promise.all([getSeq("categories"), getSeq("memos")]);
  const requestedAt = Date.now();
  const page = await api.getChanges({ categories: categoriesSince, memos: memosSince });
  unfinishedSignOut.stillSignedIn(requestedAt);
  if (await wasCleared("categories", categoriesSince)) return true;
  if (await wasCleared("memos", memosSince)) return true;
  categories.applyReceived(
    await storeReceived(applyRemoteCategories(page.categories, page.categoriesSeq)),
  );
  await memos.applyReceived(
    await storeReceived(applyRemoteMemos(page.memos, page.memosSeq, page.more)),
    page.more,
  );
  if (page.more) announceReceiveResult("page");
  return page.more;
}

// 受け取った分を端末に書く。書けなかったら(容量の不足等)知らせる。受け取った番号が進まず、黙って同じ分を受け取り直し続けるため
async function storeReceived<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    // 接続を閉じた後(新しい版・サインアウトに譲った)は、書けないのが当たり前のため、知らせない
    if (!isClosed()) announceReceiveResult("notStored");
    throw error;
  }
}

// 利用者の操作を待つ失敗なら、画面で促し、true を返す。
// サインインが要る(401)ならサインインを、画面が古い(409)なら新しい版にするよう促す
function askUser(error: unknown): boolean {
  if (error instanceof api.UnauthorizedError) {
    session.requireSignIn();
    updatePolling();
  } else if (error instanceof api.OutdatedError) markOutdated();
  else return false;
  return true;
}
