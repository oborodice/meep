import * as api from './api'
import { applyRemote, getMemo, getOutbox, getSeq, onQueued, removeOutboxEntry, type OutboxEntry } from './db'
import { memos } from './memos.svelte'

// 送るのに失敗したら、この間隔を空けて送り直す。失敗が続くたびに倍にし、上限で止める
const RETRY_MIN_MS = 5_000
const RETRY_MAX_MS = 5 * 60_000
// 画面を開いている間、ほかの端末の変更をこの間隔で受け取る
const PULL_INTERVAL_MS = 30_000

let sending = false
let sendAgain = false
let retryDelay = RETRY_MIN_MS
let retryTimer: ReturnType<typeof setTimeout> | undefined
let pulling = false
let pullTimer: ReturnType<typeof setInterval> | undefined

// 同期を始める。いつ送り、いつ受け取るかは、ここにまとめる。
// 送信待ちは、積んだとき・開いたとき(前に送り損ねた分)・オンラインに戻ったとき・画面に戻ったときに送る。
// 受け取るのは、送り終えたとき(送るのを先にし、自分の変更を先にサーバーへ入れておく)と、
// 画面を開いている間の一定間隔。画面が裏にある間は受け取りを止め、通信と電池を使わない
export function startSync(): void {
  onQueued(() => void sendOutbox())
  addEventListener('online', () => void sendOutbox())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void sendOutbox()
      startPolling()
    } else {
      stopPolling()
    }
  })
  void sendOutbox()
  if (document.visibilityState === 'visible') startPolling()
}

function startPolling(): void {
  stopPolling()
  pullTimer = setInterval(() => void pull(), PULL_INTERVAL_MS)
}

function stopPolling(): void {
  clearInterval(pullTimer)
}

// 送信待ちを全部送る。送っている最中に呼ばれたら、終わった後にもう一度送る
async function sendOutbox(): Promise<void> {
  if (sending) {
    sendAgain = true
    return
  }
  sending = true
  clearTimeout(retryTimer)
  try {
    do {
      sendAgain = false
      for (const entry of await getOutbox()) await send(entry)
    } while (sendAgain)
    retryDelay = RETRY_MIN_MS
    void pull()
  } catch (error) {
    console.error(error)
    retryTimer = setTimeout(sendOutbox, retryDelay)
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS)
  } finally {
    sending = false
  }
}

// 前回より後にサーバーで変わった分を受け取り、端末と画面に反映する。
// 失敗したら記録だけして、次のきっかけで受け取り直す
async function pull(): Promise<void> {
  // オフラインと分かっているときは、失敗するだけなので受け取らない
  if (pulling || !navigator.onLine) return
  pulling = true
  try {
    const { memos: remote, seq } = await api.getMemos(await getSeq())
    memos.applyRemote(await applyRemote(remote, seq))
  } catch (error) {
    console.error(error)
  } finally {
    pulling = false
  }
}

async function send(entry: OutboxEntry): Promise<void> {
  let response: Response
  if (entry.op === 'put') {
    const memo = await getMemo(entry.id)
    // 送信待ちを読んだ後に削除された。削除の送信待ちに置き換わっているので、次に回す
    if (!memo) return
    response = await api.putMemo(memo)
  } else {
    response = await api.deleteMemo(entry.id)
  }

  if (response.ok) return removeOutboxEntry(entry)
  // 400等は送り直しても直らないため、記録して捨てる(詰まって後ろの変更が送れなくなるのを防ぐ)。
  // 認証を入れたら、401はここで捨てずに「要ログイン」として扱う
  if (response.status >= 400 && response.status < 500) {
    console.error(`Dropped outbox entry: ${entry.op} ${entry.id} (${response.status})`)
    return removeOutboxEntry(entry)
  }
  // 500等・通信の失敗(fetch が投げる)は、送信待ちに残して後で送り直す
  throw new Error(`Failed to send outbox entry: ${entry.op} ${entry.id} (${response.status})`)
}
