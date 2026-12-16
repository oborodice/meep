import * as api from "./api";
import {
  changedOf,
  getCategory,
  getImage,
  getMemo,
  getOutbox,
  removeOutboxEntry,
  type OutboxEntry,
} from "./db";
import { IMAGE_KINDS } from "./image";

// 送信待ちを送る処理。画面にもSvelteにも頼らないため、Service Workerからも使える。
// いつ送るか・失敗したらいつ送り直すかは、呼び出し側が決める

// Background Sync で、画面と Service Worker が同じ頼みごとを指すための名前
export const SYNC_TAG = "outbox";

// 送る処理のロック(Web Locks)の名前。タブ・Service Worker のどこから送っても、同じ名前で待ち合わせる
const SEND_LOCK = "meep-send";

// 送信待ちを全部、順に送る。送り直せば直るかもしれない失敗(500等・通信の失敗)があれば、そこで投げる。
// サインインが要るとき(401)は UnauthorizedError、画面が古いとき(409)は OutdatedError を投げる。
// 画像は、メモ・カテゴリより先に送る(送信待ちは ID の順に読まれるため、並べ直す)。
// メモが先に届くと、ほかの端末が、まだサーバーにない画像を読みに行くため。
// 送るのは、端末全体でいつも1か所だけ(タブ同士・画面と Service Worker で、ロックを分け合う)。
// 2か所が同じ送信待ちを同時に送ると、古い内容が後から届いて、新しい内容を上書きすることがあるため。
// ほかが送っている間は、終わるのを待ってから送る(待つ間に積まれた変更も送る。もう送られていれば何もしない)
export function sendAll(): Promise<void> {
  return navigator.locks.request(SEND_LOCK, sendOutbox);
}

async function sendOutbox(): Promise<void> {
  const outbox = await getOutbox();
  const images = outbox.filter(({ store }) => store === "images");
  const others = outbox.filter(({ store }) => store !== "images");
  for (const entry of [...images, ...others]) await send(entry);
}

async function send(entry: OutboxEntry): Promise<void> {
  const response = await request(entry);
  // 送信待ちを読んだ後に削除された。削除の送信待ちに置き換わっているので、次に回す
  // (画像は、外されて端末から消えた。そのとき送信待ちからも外れているため、何もしない)
  if (!response) return;

  if (response.ok) return removeOutboxEntry(entry);
  // 401(未サインイン・期限切れ)は、サインインすれば送れるため捨てずに残す
  if (response.status === 401) throw new api.UnauthorizedError();
  // 409(画面が古い)は、新しい版にすれば送れるため捨てずに残す(古い画面の送信が断られて、書いたメモが消えないように)
  if (response.status === 409) throw new api.OutdatedError();
  // 400等は送り直しても直らないため、記録して捨てる(詰まって後ろの変更が送れなくなるのを防ぐ)。
  // 古い画面は先に 409 で止まるため、ここに来るのは不具合のときだけ。メモそのものは端末に残る
  if (response.status >= 400 && response.status < 500) {
    console.error(
      `Dropped outbox entry: ${entry.store} ${entry.op} ${entry.id} (${response.status})`,
    );
    return removeOutboxEntry(entry);
  }
  // 500等・通信の失敗(fetch が投げる)は、送信待ちに残して後で送り直す
  throw new Error(
    `Failed to send outbox entry: ${entry.store} ${entry.op} ${entry.id} (${response.status})`,
  );
}

// 送信待ちを、メモ・カテゴリ・画像の API に送る。送る中身が端末にもうなければ、送らずに undefined を返す
async function request(entry: OutboxEntry): Promise<Response | undefined> {
  const { id, store, op } = entry;
  if (store === "images") return sendImage(id);
  if (store === "memos") {
    if (op === "delete") return api.deleteMemo(id);
    const memo = await getMemo(id);
    return memo && api.patchMemo(memo, changedOf(entry));
  }
  if (op === "delete") return api.deleteCategory(id);
  const category = await getCategory(id);
  return category && api.putCategory(category);
}

// 大きい画像とサムネイルを、順に置く。どちらかが失敗したら、残りは送らずにその応答を返す。
// 送り直すと、置けた方も送り直すが、サーバーは1度置いた画像を書き換えずに成功を返すため困らない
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
