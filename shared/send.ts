import * as api from "./api";
import { getCategory, getMemo, getOutbox, removeOutboxEntry, type OutboxEntry } from "./db";

// 送信待ちを送る処理。画面にもSvelteにも頼らないため、Service Workerからも使える。
// いつ送るか・失敗したらいつ送り直すかは、呼び出し側が決める

// Background Sync で、画面と Service Worker が同じ頼みごとを指すための名前
export const SYNC_TAG = "outbox";

// 送信待ちを全部、順に送る。送り直せば直るかもしれない失敗(500等・通信の失敗)があれば、そこで投げる。
// ログインが要るとき(401)は UnauthorizedError を投げる
export async function sendAll(): Promise<void> {
  for (const entry of await getOutbox()) await send(entry);
}

async function send(entry: OutboxEntry): Promise<void> {
  const response = await request(entry);
  // 送信待ちを読んだ後に削除された。削除の送信待ちに置き換わっているので、次に回す
  if (!response) return;

  if (response.ok) return removeOutboxEntry(entry);
  // 401(未ログイン・期限切れ)は、ログインすれば送れるため捨てずに残す
  if (response.status === 401) throw new api.UnauthorizedError();
  // 400等は送り直しても直らないため、記録して捨てる(詰まって後ろの変更が送れなくなるのを防ぐ)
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

// 送信待ちを、メモ・カテゴリの API に送る。送る中身が端末にもうなければ、送らずに undefined を返す
async function request({ id, store, op }: OutboxEntry): Promise<Response | undefined> {
  if (store === "memos") {
    if (op === "delete") return api.deleteMemo(id);
    const memo = await getMemo(id);
    return memo && api.putMemo(memo);
  }
  if (op === "delete") return api.deleteCategory(id);
  const category = await getCategory(id);
  return category && api.putCategory(category);
}
