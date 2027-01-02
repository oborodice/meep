import { getOutbox, isClosed, OpenTimedOutError, type OutboxEntry } from "#shared/db";
import { DAY_MS, MINUTE_MS } from "#shared/time";
import { ShownFor } from "../shown-for.svelte";
import { STALE_AFTER_DAYS } from "./stale";

// 同期の状態。画面に「送れていないメモがあるか」・「まだ受け取れていないか」を出すために使う(SyncStatus.svelte)。
// 数え直す・失敗を記録するのは、送る・受け取る処理(sync.ts)が、待った長さを知らせるのは、ロックを取る処理(send-lock.ts)が行う

const STALE_AFTER_MS = STALE_AFTER_DAYS * DAY_MS;
// 受け取れないまま、これだけたったら知らせる(サーバの短い不調では、出さないように)
export const RECEIVE_FAILING_LONG_MS = MINUTE_MS;

// 送信待ちが、すぐには送れない理由。stale: STALE_AFTER_MS より長く残っている、offline: ブラウザがオフラインと見ている、
// failing: 前に送ったときに失敗し、その後まだ送れていない(サインインが要る・画面が古いと分かったときは、立ても下ろしもしない)
export type HeldBy = "stale" | "offline" | "failing";

// 起動したときに、端末から読み込めなかった理由。timedOut: データベースを開くのを待ちきれなかった(ほかのタブが待たせていることがある)
export type LoadFailure = "timedOut" | "other";

// 送信待ちにあるメモ・カテゴリの ID。画像は数えない(件数は、書いたものの数で伝えるため。
// 画像はメモより先に送るため、画像が残っている間は、たいていそのメモも残っている)
let pendingIds = $state.raw<ReadonlySet<string>>(new Set());
let imagesPending = $state(false);
let stale = $state(false);
let online = $state(navigator.onLine);
let failing = $state(false);
let receiving = $state(false);
let receiveFailing = $state(false);
// 受け取れないまま、一定間隔の受け取りを続けている長さ
let receiveFailingMs = $state(0);
const receiveFailingLong = $derived(receiveFailingMs >= RECEIVE_FAILING_LONG_MS);
let waitingLong = $state(false);
let outdated = $state(false);
let writesFailing = $state(false);
let imageSaveFailed = $state(false);
let receiveSaveFailed = $state(false);
let loadFailure = $state<LoadFailure | null>(null);
// offline: できなかったと分かったときに、オフラインだった
export type SyncResult = "done" | "failed" | "offline";
// 同期ボタンを押してどうなったか。送れなかった(受け取っていない)・送れたが受け取れなかったを分ける
export type SyncOutcome = "done" | "notSent" | "notReceived";

// 同期ボタンを押した結果(syncStatus.result)
const done = new ShownFor();
let failed = $state.raw<{ outcome: Exclude<SyncOutcome, "done">; offline: boolean } | null>(null);

// 押した後に送れたら、送れなかった結果を消す(残すと、送れていない知らせが消えたとたんに、その後ろから古い結果が出てくるため。
// 送った後の受け取りにも失敗したら、長く続くまで何も出ないが、一定間隔で受け取り直す)。
// 受け取れなかった結果は、送れても、まだ違うとは言えないため残す
// 送れずにいたのなら、受け取れていない長さも数え直す(続く受け取りもできることが多く、それまでの間だけ、受け取れていない知らせが出ないように)
function onSent(): void {
  if (failed?.outcome === "notSent") failed = null;
  if (failing) receiveFailingMs = 0;
}

addEventListener("online", () => (online = true));
addEventListener("offline", () => {
  online = false;
  // つながった直後に、受け取り直す前から知らせないように
  receiveFailingMs = 0;
});

// 送信待ちのうち、件数に数えるもの(メモ・カテゴリ。画像は数えない)の ID と、画像があるか
export function countOutbox(outbox: readonly OutboxEntry[]): {
  ids: ReadonlySet<string>;
  images: boolean;
} {
  return {
    ids: new Set(outbox.filter(({ store }) => store !== "images").map(({ id }) => id)),
    images: outbox.some(({ store }) => store === "images"),
  };
}

// 送信待ちを数え直す。端末を読めなければ(新しい版に譲った・サインアウトで消した後等)、記録して前のままにする
// (待たずに呼ぶ所が多く、投げると受け取る所がないため)
async function recount(): Promise<void> {
  try {
    const outbox = await getOutbox();
    ({ ids: pendingIds, images: imagesPending } = countOutbox(outbox));
    // ほかのタブ・Service Worker が送り終えたとき
    if (outbox.length === 0) onSent();
    const now = Date.now();
    // 端末の時計が進んでいたときに積んだものは、進んでいた分だけ遅れて気付く(めったになく、それで済ませる)
    stale = outbox.some(({ queuedAt }) => now - queuedAt > STALE_AFTER_MS);
  } catch (error) {
    console.error(error);
  }
}

// 最後に頼まれた数え直し(終わっていることもある)と、そのうち、まだ始めていないもの
let lastRecount = Promise.resolve();
let waitingRecount: Promise<void> | undefined;

export const syncStatus = {
  // 送信待ちの件数(ほかのタブ・Service Worker が送った分は、画像まで送り終えて、その結果が届いたときに反映される。sync.ts)
  get pending(): number {
    return pendingIds.size;
  },
  // 送信待ちに画像があるか(件数には数えない。メモを送った後に画像を積み直すと、画像だけが残ることがある。shared/send.ts)
  get imagesPending(): boolean {
    return imagesPending;
  },
  // ブラウザがオンラインと見ているか
  get online(): boolean {
    return online;
  },
  // 送信待ちが、すぐには送れない理由(送信待ちがなくても返す)。重なったら、先に伝えるものを返す。null なら、送れている・送っている途中(たいていはすぐ終わる)。
  // 利用者の操作を待っているか(サインインが要る・画面が古い)と、ほかのタブを長く待っているかは、これでは分からない
  // (session.signInRequired・outdated・waitingLong で見る)。
  // 同期の知らせ(SyncStatus.svelte)とカードの印(isWaiting)が、同じ条件で出るように、どちらもこれを見る
  get heldBy(): HeldBy | null {
    if (stale) return "stale";
    if (!online) return "offline";
    if (failing) return "failing";
    return null;
  },

  // 受け取りの最中か(何ページにも分かれていれば、終わりまで。受け取る前に、送り終えるのを待つ間も含める)
  get receiving(): boolean {
    return receiving;
  },
  setReceiving(value: boolean): void {
    receiving = value;
  },
  // 前回受け取ったときに失敗したか(サインインが要る・画面が古いときは含めない)。次に(何ページにも分かれていれば、その1ページでも)受け取れるまで戻らない
  get receiveFailing(): boolean {
    return receiveFailing;
  },
  setReceiveFailing(value: boolean): void {
    receiveFailing = value;
  },
  // 失敗したまま、長く受け取れていないか。終わりまで受け取れる(received)か、送れるようになるか、オフラインになるまで戻らない
  // (1ページ受け取れただけで戻すと、終わるまでの間、後ろに隠れていた「同期できませんでした。」が出るため)
  get receiveFailingLong(): boolean {
    return receiveFailingLong;
  },
  // 一定間隔の受け取り(sync.ts)が回ってくるたびに、その間隔を足す。時刻の差で測ると、眠っていた間・裏にあった間も入り、
  // 失敗の回数で測ると、書くたびの受け取りで早く、応えないサーバでは遅くなるため
  addReceiveFailingTime(ms: number): void {
    if (receiveFailing && online) receiveFailingMs += ms;
  },

  // ほかのタブ・Service Worker が送る・受け取るのを、長く待っているか(send-lock.ts)
  get waitingLong(): boolean {
    return waitingLong;
  },
  setWaitingLong(value: boolean): void {
    waitingLong = value;
  },

  // この画面が古く、サーバが受け付けないため(409。shared/build.ts)、送ることも受け取ることもできないか。
  // 更新して新しい版になるまで戻らない
  get outdated(): boolean {
    return outdated;
  },
  setOutdated(): void {
    outdated = true;
  },

  // 端末への保存に失敗したままのものがあるか(容量の不足等)。ほかのものを保存できても、失敗したものが書けるまで戻らない(受け取った分の失敗は、次に受け取れたら戻る)
  get saveFailed(): boolean {
    return writesFailing || imageSaveFailed || receiveSaveFailed;
  },
  // saveFailed のうち、このタブで書いたもの(メモ・カテゴリ・書きかけ・画像)の保存に失敗したままか(受け取った分は含めない)
  get ownSaveFailed(): boolean {
    return writesFailing || imageSaveFailed;
  },
  // ownSaveFailed のうち、書けずに書き直しを待っているメモ・カテゴリ・書きかけがあるか(edit-locks.ts)。
  // 画像は含めない(書き直さず、書けなかったときに外して伝え終えているため)
  get writesFailing(): boolean {
    return writesFailing;
  },
  // 端末のデータベースを閉じた後は、書き直しをやめても、書けていないままのため下ろさない(更新すると消えると、伝え続けるため)
  setWritesFailing(value: boolean): void {
    if (!value && isClosed()) return;
    writesFailing = value;
  },
  // 画像を書けなかったか。画像は書き直さず、メモから外し、付けた欄がどの画像が付かなかったかを知らせるため、
  // 次に何かを保存できたら下ろす(書き直しを待つものがないのに、出したままにしないように)
  setImageSaveFailed(value: boolean): void {
    imageSaveFailed = value;
  },
  // 受け取った分を、端末に保存できなかった。書いて保存できても戻さない(受け取った分は、まだ保存できていないため)
  setReceiveSaveFailed(): void {
    receiveSaveFailed = true;
  },

  // 起動したときに、端末に保存したメモ・カテゴリを読み込めなかった理由。null なら、失敗していない。読み込み直すまで、null には戻らない
  get loadFailure(): LoadFailure | null {
    return loadFailure;
  },
  setLoadFailed(error: unknown): void {
    loadFailure = error instanceof OpenTimedOutError ? "timedOut" : "other";
  },

  // このメモが、送れるのを待っているか(送信待ちにあり、すぐには送れない)。カードの印に使う。
  // 送っている途中(すぐ終わる)は含めない。書くたびに印が一瞬出て、ちらつかないように。
  // ほかのタブを長く待っている(waitingLong)だけのときも含めない(そのタブが送り終えたかは、数え直すまで分からず、届いたメモにも印が残るため)
  isWaiting(id: string): boolean {
    return syncStatus.heldBy !== null && pendingIds.has(id);
  },

  // 送信待ちを数え直す(recount)。
  // 数えている間に何度頼まれても、終わってから1度だけ数え直す。カテゴリを消すと、中のメモの数だけ続けて積まれ、
  // そのたびに送信待ちを全部読むと、件数の2乗の時間がかかるため
  refresh(): Promise<void> {
    if (waitingRecount) return waitingRecount;
    lastRecount = lastRecount.then(() => {
      waitingRecount = undefined;
      return recount();
    });
    waitingRecount = lastRecount;
    return waitingRecount;
  },

  // 送った結果を入れる。このタブのほか、ほかのタブ・Service Worker が送った結果も入る(sync.ts)
  setFailing(value: boolean): void {
    if (!value) onSent();
    failing = value;
  },

  // 同期ボタンを押した結果(できた・できなかった・オフライン)。できたは NOTICE_SHOWN_MS の後に消える。
  // できなかったは(オフラインも)、次に受け取れる(送れなかったのなら、送れる)まで出しておく(時間で消すと、読み終える前・気付く前に消えることがあるため)
  get result(): SyncResult | null {
    if (failed) return failed.offline ? "offline" : "failed";
    return done.shown ? "done" : null;
  },
  showResult(outcome: SyncOutcome): void {
    if (outcome === "done") {
      failed = null;
      // しばらくすると消えるため、モーダルの dialog が閉じるまで待って出す。
      // サインイン画面に切り替わって閉じたときは、読まれずに消えてよい(サインインし直した後には、古い結果のため)
      done.showWhenReadable(undefined);
    } else {
      // 残り、SyncStatus.svelte が読ませ直すため、待たずに出す(待つと、その間に受け取れた後に出ることもある)
      failed = { outcome, offline: !online };
      done.hide();
    }
  },
  clearResult(): void {
    failed = null;
    done.hide();
  },
  // 受け取れた(自動で受け取ったときも)。できなかった結果を消す。
  // 送るほうがまだ送れていなければ、送れていない知らせ(SyncStatus.svelte)が出るため、消してよい
  received(): void {
    failed = null;
    receiveSaveFailed = false;
    receiveFailingMs = 0;
  },
};
