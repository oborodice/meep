import { getMemo, getOutbox, onQueued, removeOutboxEntry, type OutboxEntry } from './db'

// 送るのに失敗したら、この間隔を空けて送り直す。失敗が続くたびに倍にし、上限で止める
const RETRY_MIN_MS = 5_000
const RETRY_MAX_MS = 5 * 60_000

let sending = false
let sendAgain = false
let retryDelay = RETRY_MIN_MS
let retryTimer: ReturnType<typeof setTimeout> | undefined

// 同期を始める。いつ送るか(あとで、いつ受け取るか)は、ここにまとめる。
// 送信待ちは、積んだとき・開いたとき(前に送り損ねた分)・オンラインに戻ったときに送る
export function startSync(): void {
  onQueued(() => void sendOutbox())
  addEventListener('online', () => void sendOutbox())
  void sendOutbox()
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
  } catch (error) {
    console.error(error)
    retryTimer = setTimeout(sendOutbox, retryDelay)
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS)
  } finally {
    sending = false
  }
}

async function send(entry: OutboxEntry): Promise<void> {
  const url = `/api/memos/${entry.id}`
  let response: Response
  if (entry.op === 'put') {
    const memo = await getMemo(entry.id)
    // 送信待ちを読んだ後に削除された。削除の送信待ちに置き換わっているので、次に回す
    if (!memo) return
    const { body, createdAt, updatedAt } = memo
    response = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body, createdAt, updatedAt }),
    })
  } else {
    response = await fetch(url, { method: 'DELETE' })
  }

  if (response.ok) return removeOutboxEntry(entry)
  // 400等は送り直しても直らないため、記録して捨てる(詰まって後ろの変更が送れなくなるのを防ぐ)。
  // 認証を入れたら、401はここで捨てずに「要ログイン」として扱う
  if (response.status >= 400 && response.status < 500) {
    console.error(`送信待ちを捨てた: ${entry.op} ${entry.id} (${response.status})`)
    return removeOutboxEntry(entry)
  }
  // 500等・通信の失敗(fetch が投げる)は、送信待ちに残して後で送り直す
  throw new Error(`送信に失敗: ${entry.op} ${entry.id} (${response.status})`)
}
