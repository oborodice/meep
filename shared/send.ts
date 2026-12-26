import * as api from "./api";
import {
  getCategory,
  getImage,
  getOutbox,
  removeOutboxEntry,
  requeueImages,
  startSendingMemo,
  type OutboxEntry,
} from "./db";
import { IMAGE_KINDS } from "./image";

// 送信待ちを送る処理。画面にもSvelteにも頼らないため、Service Workerからも使える。
// いつ送るか・失敗したらいつ送り直すかは、呼び出し側が決める

// Background Sync で、画面と Service Worker が同じ頼みごとを指すための名前
export const SYNC_TAG = "outbox";

// 送る処理のロック(Web Locks)の名前。タブ・Service Worker のどこから送っても、同じ名前で待ち合わせる
const SEND_LOCK = "meep-send";

// 送った結果を、同じ端末の画面に知らせる通り道(BroadcastChannel)の名前。届けるのは、送り直すつもりで失敗したか(boolean)
const RESULT_CHANNEL = "meep-send-result";

// ほかのタブ・Service Worker が送ったときに、その結果を受け取る。送信待ちは端末で1つで、どこが送っても変わるため。
// このタブが送った結果も届く(受け取る側は、自分の結果と重ねて受け取っても困らないようにする)
export function onSendResult(listener: (failed: boolean) => void): void {
  new BroadcastChannel(RESULT_CHANNEL).addEventListener(
    "message",
    ({ data }: MessageEvent<boolean>) => listener(data),
  );
}

function announceResult(failed: boolean): void {
  const channel = new BroadcastChannel(RESULT_CHANNEL);
  channel.postMessage(failed);
  channel.close();
}

// 送信待ちを全部、順に送る。送り直せば直るかもしれない失敗(500等・400 以外の 4xx・通信の失敗)があれば、そこで投げる。
// 利用者の操作を待つ失敗は、throwIfWaitsForUser(api.ts)のとおりに投げる。
// 送信待ちは ID の順に読まれるため、画像・カテゴリの作成と変更・メモ・カテゴリの削除の順に並べ直して送る。
// メモが先に届くと、ほかの端末が、まだサーバにない画像を読みに行ったり、まだ知らないカテゴリのメモを未分類に出したりするため。
// カテゴリの削除は、そのカテゴリのメモをゴミ箱に移す変更(メモの送信待ち)が届いてから送る。
// 送るのは、端末全体でいつも1か所だけ(タブ同士・画面と Service Worker で、ロックを分け合う。withSendLock)。
// 2か所が同じ送信待ちを同時に送ると、古い内容が後から届いて、新しい内容を上書きすることがあるため。
// ほかが送っている間は、終わるのを待ってから送る(待つ間に積まれた変更も送る。もう送られていれば何もしない)。
// 終わったら、結果を知らせる(onSendResult)。知らせる順が送った順になるように、ロックの中で知らせる。
// 利用者の操作を待つ失敗では知らせない(送り直しても、サインインか更新をするまで送れず、「送り直す失敗」ではないため)
export function sendAll(): Promise<void> {
  return withSendLock(async () => {
    try {
      await sendQueued();
      announceResult(false);
    } catch (error) {
      if (!api.waitsForUser(error)) announceResult(true);
      throw error;
    }
  });
}

// 端末全体で送ることと重ねずに、task を行う(送るのと同じロックを取る)。
// 受け取りも、このロックの中で行う(sync.ts)。受け取りの途中で、どこか(ほかのタブ・Service Worker)が送り終えると、
// 送ったものは送信待ちから消えているため、送る前の古い中身を受け取って、送ったばかりの中身を上書きしてしまう。
// 受け取りどうしも順になるため、受け取った番号も戻らない
export function withSendLock<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks.request(SEND_LOCK, task);
}

// メモの応答で、サーバに置かれていない画像を積み直したら、送信待ちを読み直して、その画像も送る
async function sendQueued(): Promise<void> {
  let requeued: boolean;
  do {
    requeued = false;
    const beforeMemos = (await getOutbox()).filter((entry) => rank(entry) < MEMO_RANK);
    for (const entry of byRank(beforeMemos)) await send(entry);
    // メモは送る瞬間の中身を送るため、画像を置いている間(大きい画像は時間がかかる)に付けた画像・作ったカテゴリも、
    // メモより先に送れるよう、メモの前に読み直す。読み直すのは1度だけ(付け続けられても、送り終えるように)。
    // この後に積まれたものは次の送信で送る(メモが先に届いても、ほかの端末で壊れた画像の印や未分類に出るのは、それが届いて、
    // その端末が次に受け取るまでの間だけ。読めなかった画像は、受け取れた後に読み直す: LoadedImage.retryFailed)
    for (const entry of byRank(await getOutbox())) {
      if (await send(entry)) requeued = true;
    }
  } while (requeued);
}

const MEMO_RANK = 2;

// 送る順に並べる(順番の理由は sendAll)
function byRank(outbox: OutboxEntry[]): OutboxEntry[] {
  return outbox.toSorted((a, b) => rank(a) - rank(b));
}

// 送る順番(小さい方から送る)
function rank({ store, op }: OutboxEntry): number {
  if (store === "images") return 0;
  if (store === "memos") return MEMO_RANK;
  return op === "put" ? 1 : 3;
}

// 1件を送る。サーバに置かれていない画像を積み直したら true
async function send(entry: OutboxEntry): Promise<boolean> {
  if (entry.op !== "patch") return settle(entry, await request(entry));
  const sending = await startSendingMemo(entry.id);
  if (!sending) return false;
  const { memo, token, changed, hasNewer } = sending;
  const requeued = await settle({ ...entry, token }, await api.patchMemo(memo, changed, token));
  // 前に送りかけた変更を片付けたら、その後の変更を続けて送る
  const requeuedByNewer = hasNewer && (await send(entry));
  return requeued || requeuedByNewer;
}

// 送った応答に合わせて、送信待ちを片付ける(entry の token は、送った変更のもの)
async function settle(entry: OutboxEntry, response: Response | undefined): Promise<boolean> {
  // 送信待ちを読んだ後に削除された。削除の送信待ちに置き換わっているので、次に回す
  // (画像は、外されて端末から消えた。そのとき送信待ちからも外れているため、何もしない)
  if (!response) return false;

  if (response.ok) {
    // 積み直してから、メモの送信待ちを消す(間で止まっても、画像の送り直しを失わないように)
    const requeued = await requeueMissingImages(entry, response);
    await removeOutboxEntry(entry);
    return requeued;
  }
  // 401(未サインイン・期限切れ)はサインインすれば、409(画面が古い)は新しい版にすれば送れるため、捨てずに残して投げる
  // (古い画面の送信が断られて、書いたメモが消えないように)
  api.throwIfWaitsForUser(response);
  // 400(中身が正しくない)は送り直しても直らないため、記録して捨てる(詰まって後ろの変更が送れなくなるのを防ぐ)。
  // 古い画面は先に 409 で止まるため、ここに来るのは不具合のときだけ。メモそのものは端末に残る。
  // サーバが送信待ちに返す 4xx は、ほかに 401・409 だけ。それ以外の 4xx(Cloudflare が上限・混雑で返すもの等)は、
  // 待てば通りうるため、捨てずに 500 と同じく送り直す
  if (response.status === 400) {
    console.error(
      `Dropped outbox entry: ${entry.store} ${entry.op} ${entry.id} (${response.status})`,
    );
    await removeOutboxEntry(entry);
    return false;
  }
  // 500等・400 以外の 4xx・通信の失敗(fetch が投げる)は、送信待ちに残して後で送り直す
  throw new Error(
    `Failed to send outbox entry: ${entry.store} ${entry.op} ${entry.id} (${response.status})`,
  );
}

// メモを送った応答に、サーバに置かれていない画像があれば、送信待ちに積み直す。積み直したら true(理由は api.ts の MemoPatchResponse)
async function requeueMissingImages(entry: OutboxEntry, response: Response): Promise<boolean> {
  if (entry.op !== "patch" || response.status !== 200) return false;
  const { missingImages }: api.MemoPatchResponse = await response.json();
  return missingImages.length > 0 && requeueImages(missingImages);
}

// メモの追加・編集(patch)のほかの送信待ちを送る。送る中身が端末にもうなければ、送らずに undefined を返す
async function request(
  entry: Exclude<OutboxEntry, { op: "patch" }>,
): Promise<Response | undefined> {
  const { id } = entry;
  if (entry.op === "delete") {
    return entry.store === "memos" ? api.deleteMemo(id) : api.deleteCategory(id);
  }
  if (entry.store === "images") return sendImage(id);
  const category = await getCategory(id);
  return category && api.putCategory(category, entry.token);
}

// 大きい画像とサムネイルを、順に置く。どちらかが失敗したら、残りは送らずにその応答を返す。
// 送り直すと、置けた方も送り直すが、サーバは1度置いた画像を書き換えずに成功を返すため困らない
async function sendImage(id: string): Promise<Response | undefined> {
  let response: Response | undefined;
  for (const kind of IMAGE_KINDS) {
    const image = await getImage(id, kind);
    if (!image) return undefined;
    response = await api.putImage(id, kind, image);
    if (!response.ok) return response;
  }
  return response;
}
