import * as api from "./api";
import {
  getCategory,
  getImage,
  getMemosByIds,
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

// 画面がなくなるときに、残した文字と送信待ちを送るよう、Service Worker に頼む知らせ(src/lib/sync/after-closing.ts から sw/sw.ts へ)
export const SEND_LEFT = "send-left";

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

// 送信待ちを全部、順に送る。送り直せば直るかもしれない失敗(500等・400 以外の 4xx・通信の失敗)があれば、投げる
// (画像の失敗は、画像を待たないものを送り終えてから。ほかの失敗は、すぐに)。
// 利用者の操作を待つ失敗は、いつもそこで止まり、throwIfWaitsForUser(api.ts)のとおりに投げる。
// 送信待ちは ID の順に読まれるため、カテゴリの作成と変更・メモ・カテゴリの削除の順に並べ直して送る。
// 画像がまだ送信待ちにあるメモは、その画像を送れるまで送らない。
// メモが先に届くと、ほかの端末が、まだサーバにない画像を読みに行ったり、まだ知らないカテゴリのメモを未分類に出したりするため。
// カテゴリの削除は、そのカテゴリのメモをゴミ箱に移す変更(メモの送信待ち)が届いてから送る。
// 送るのは、端末全体でいつも1か所だけ(タブ同士・画面と Service Worker で、ロックを分け合う。withSendLock)。
// 2か所が同じ送信待ちを同時に送ると、古い内容が後から届いて、新しい内容を上書きすることがあるため。
// ほかが送っている間は、終わるのを待ってから送る(待つ間に積まれた変更も送る。もう送られていれば何もしない)
export function sendAll(): Promise<void> {
  return withSendLock(() => sendQueued());
}

// 端末全体で送ることと重ねずに、task を行う(送るのと同じロックを取る)。
// 受け取りも、このロックの中で行う(sync.ts)。受け取りの途中で、どこか(ほかのタブ・Service Worker)が送り終えると、
// 送ったものは送信待ちから消えているため、送る前の古い中身を受け取って、送ったばかりの中身を上書きしてしまう。
// 受け取りどうしも順になるため、受け取った番号も戻らない
export function withSendLock<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks.request(SEND_LOCK, task);
}

// sendAll の中身。送るロックの中で呼ぶ。画面は、ロックを長く待っていることを知らせるため、ロックを取るところから
// 自分で行う(src/lib/sync/send-lock.ts)。
// onReadySent は、画像を待たないものを送り終えるたびに呼ぶ(その後の画像に時間がかかるため)。false を返したら、残りの画像は送らずに終える。
// 終わったら、結果を知らせる(onSendResult)。sendAll ではなくここで知らせるのは、画面が送ったときも
// 知らせるため。ロックの中で知らせるのは、知らせる順を、送った順にするため。
// 利用者の操作を待つ失敗では知らせない(送り直しても、サインインか更新をするまで送れず、「送り直す失敗」ではないため)
export async function sendQueued(onReadySent?: () => boolean): Promise<void> {
  try {
    // 途中で終えたなら、前に送れなかった画像を送り直していないかもしれないため、知らせない(前の結果のままにする)
    if (await sendInTurn(onReadySent)) announceResult(false);
  } catch (error) {
    if (!api.waitsForUser(error)) announceResult(true);
    throw error;
  }
}

// 画像を待たないものを先に送り、画像を1枚送るたびに、その間に積まれたものと、その画像を待っていたメモを送る
// (遅い回線では、画像1枚に何分もかかることがあるため)。
// 画像のほかを送れなければ、画像も送らない(たいていは通信かサーバの不調で、画像も送れない。大きい画像まで試すと、
// 送れないと分かるまでが延びるため)。
// 送れない画像があれば、残りの画像は次の送信に任せる(1枚ごとに LARGE_TIMEOUT_MS(api.ts)まで待つと、何分もロックを持ち続け、
// その間、どのタブも送ることも受け取ることもできない。断られるだけのときも、何枚もの画像を送っては捨てることになる)。
// メモの応答で、サーバに置かれていない画像を積み直したら、その画像も送る。
// 返すのは、残りの画像まで送り終えたか(onReadySent に止められたら false)
async function sendInTurn(onReadySent?: () => boolean): Promise<boolean> {
  let stopped = false;
  const sendOthers = async () => {
    const requeued = await sendReady();
    stopped = onReadySent?.() === false;
    return requeued;
  };
  await sendOthers();
  let requeued: boolean;
  do {
    requeued = false;
    for (const image of imagesInTurn(await getOutbox())) {
      if (stopped) return false;
      try {
        await send(image);
      } catch (error) {
        if (api.waitsForUser(error)) throw error;
        lastFailedImage = image.id;
        await sendOthers();
        throw error;
      }
      if (await sendOthers()) requeued = true;
    }
  } while (requeued);
  return true;
}

// 最後に送れなかった画像の ID。次は、その後ろの画像から送る(いつも同じ画像から送ると、
// 送れない画像が1枚あるだけで、後ろの画像と、それが付いたメモを、いつまでも送れないため)。
// 端末には残さないため、読み込み直したとき・Service Worker が起こされたときは、初めの画像からになる
// (画面を開いていれば、送り直すうちに後ろへ進むため、保存するものを増やすほどではない)
let lastFailedImage = "";

function imagesInTurn(outbox: OutboxEntry[]): OutboxEntry[] {
  // 送信待ちは ID の順に並んでいる
  const images = outbox.filter(({ store }) => store === "images");
  const isAfter = ({ id }: OutboxEntry) => id > lastFailedImage;
  return [...images.filter(isAfter), ...images.filter((image) => !isAfter(image))];
}

// 画像のほかの送信待ちのうち、画像を待たないものを送る。サーバに置かれていない画像を積み直したら true。
// 待つのは、画像がまだ送信待ちにあるメモと、そのメモがある間のカテゴリの削除(どのカテゴリの削除も待つ。
// サーバは、カテゴリを消すと中のメモをゴミ箱に入れるため、そこからほかへ移したメモが待っている間に消すと、
// そのメモもゴミ箱に入ってしまう。待つメモが前にどのカテゴリにあったかは、端末に残っていない)。
// 画像を送っている間に付けた画像・作ったカテゴリも見るよう、呼ばれるたびに送信待ちを読み直す。
// 読んだ後に積まれたものは次の送信で送る(メモが先に届いても、ほかの端末で未分類に出るのは、それが届いて、その端末が次に
// 受け取るまで、壊れた画像の印が出るのは、次に読み直すまでの間だけ: LoadedImage.retryFailed)
async function sendReady(): Promise<boolean> {
  const outbox = await getOutbox();
  const waiting = await memosWaitingForImages(outbox);
  let requeued = false;
  for (const entry of outbox.toSorted((a, b) => rank(a) - rank(b))) {
    if (entry.store === "images" || waiting.has(entry.id)) continue;
    if (entry.store === "categories" && entry.op === "delete" && waiting.size > 0) continue;
    if (await send(entry)) requeued = true;
  }
  return requeued;
}

// 追加・編集を送るメモのうち、画像がまだ送信待ちにあるものの ID
async function memosWaitingForImages(outbox: OutboxEntry[]): Promise<Set<string>> {
  const images = new Set(outbox.filter(({ store }) => store === "images").map(({ id }) => id));
  if (images.size === 0) return new Set();
  // 画像を1枚送るたびに調べるため、まとめて読む(1つずつ読むと、何百も溜まったときに、時間のほとんどがこれになる)
  const memos = await getMemosByIds(outbox.filter(({ op }) => op === "patch").map(({ id }) => id));
  return new Set(
    memos.filter((memo) => memo.images.some(({ id }) => images.has(id))).map(({ id }) => id),
  );
}

// 画像のほかを送る順番(小さい方から送る。理由は sendAll)
function rank({ store, op }: OutboxEntry): number {
  if (store === "memos") return 1;
  return op === "put" ? 0 : 2;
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
