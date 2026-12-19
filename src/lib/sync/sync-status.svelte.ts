import { getOutbox } from "#shared/db";
import { DAY_MS } from "#shared/time";

// 同期の状態。画面に「送れていないメモがあるか」を出すために使う(SyncStatus.svelte)。
// 数え直す・失敗を記録するのは、送る処理(sync.ts)が行う

// 送信待ちがこれより長く残っていたら、理由を問わず目立たせる(裏で詰まっていることに気付けるように)。
// 変えたら、SyncStatus.svelte の文言(「1日以上」)も変える
export const STALE_AFTER = DAY_MS;

// 送信待ちにあるメモ・カテゴリの ID。画像は数えない(件数は、書いたものの数で伝えるため。
// 画像はメモより先に送るため、画像が残っている間は、たいていそのメモも残っている)
let pendingIds = $state.raw<ReadonlySet<string>>(new Set());
// 送信待ちが STALE_AFTER より長く残っているか
let stale = $state(false);
let online = $state(navigator.onLine);
let failing = $state(false);
// この画面が古く、サーバが受け付けないか(409。shared/build.ts)。更新して新しい版になるまで戻らない
let outdated = $state(false);
// 前回、端末への保存に失敗したか(容量の不足等)。次に保存できたら戻る
let saveFailed = $state(false);
// 同期ボタンを押した結果(できた・できなかった)
export type SyncResult = "done" | "failed";

// 同期ボタンを押した結果(できたは、しばらく出してから消す)
let result = $state<SyncResult | null>(null);
let resultTimer: ReturnType<typeof setTimeout> | undefined;

// 同期ボタンの結果を出しておく時間
export const RESULT_SHOWN_MS = 3_000;

addEventListener("online", () => (online = true));
addEventListener("offline", () => (online = false));

export const syncStatus = {
  // 送信待ちの件数(ほかのタブ・Service Worker が送った分は、次に数え直したときに反映される)
  get pending(): number {
    return pendingIds.size;
  },
  // ブラウザがオンラインと見ているか
  get online(): boolean {
    return online;
  },
  // 前回送ったときに失敗したか(サインインが要るときは含めない)
  get failing(): boolean {
    return failing;
  },

  // この画面が古く、送ることも受け取ることもできないか
  get outdated(): boolean {
    return outdated;
  },
  setOutdated(): void {
    outdated = true;
  },

  // 前回、端末への保存に失敗したか
  get saveFailed(): boolean {
    return saveFailed;
  },
  setSaveFailed(value: boolean): void {
    saveFailed = value;
  },

  // 送信待ちが1日より長く残っているか(数え直したときに確かめる)
  get stale(): boolean {
    return stale;
  },
  // このメモが、送れるのを待っているか(送信待ちにあり、オフライン・前回送ったときに失敗した・送信待ちが長く残っている)。
  // カードの印に使う。同期の知らせ(SyncStatus.svelte)が出る条件と同じにし、送っている途中(すぐ終わる)は含めない。
  // 書くたびに印が一瞬出て、ちらつかないように
  isWaiting(id: string): boolean {
    return (!online || failing || stale) && pendingIds.has(id);
  },

  // 送信待ちを数え直す。端末を読めなければ(新しい版に譲った・サインアウトで消した後等)、記録して前のままにする
  // (待たずに呼ぶ所が多く、投げると受け取る所がないため)
  async refresh(): Promise<void> {
    try {
      const outbox = await getOutbox();
      pendingIds = new Set(outbox.filter(({ store }) => store !== "images").map(({ id }) => id));
      stale = outbox.some(({ queuedAt }) => Date.now() - queuedAt > STALE_AFTER);
    } catch (error) {
      console.error(error);
    }
  },

  setFailing(value: boolean): void {
    failing = value;
  },

  // 同期ボタンを押した結果(できた・できなかった)。できたは RESULT_SHOWN_MS の後に消える。
  // できなかったは、次に受け取れるまで出しておく(時間で消すと、読み終える前・気付く前に消えることがあるため)
  get result(): SyncResult | null {
    return result;
  },
  showResult(ok: boolean): void {
    result = ok ? "done" : "failed";
    clearTimeout(resultTimer);
    if (ok) resultTimer = setTimeout(() => (result = null), RESULT_SHOWN_MS);
  },
  clearResult(): void {
    result = null;
  },
  // 受け取れた(自動で受け取ったときも)。できなかった結果を消す。
  // 送るほうがまだ送れていなければ、送れていない知らせ(SyncStatus.svelte)が出るため、消してよい
  received(): void {
    if (result === "failed") result = null;
  },
};
