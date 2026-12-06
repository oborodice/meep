import { getOutboxIds } from "#shared/db";

// 同期の状態。画面に「送れていないメモがあるか」を出すために使う(SyncStatus.svelte)。
// 数え直す・失敗を記録するのは、送る処理(sync.ts)が行う

// 送信待ちにあるメモの ID
let pendingIds = $state.raw<ReadonlySet<string>>(new Set());
let online = $state(navigator.onLine);
let failing = $state(false);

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
  // 前回送ったときに失敗したか(ログインが要るときは含めない)
  get failing(): boolean {
    return failing;
  },

  // このメモが、送れるのを待っているか(送信待ちにあり、オフライン・前回送ったときに失敗した)。カードの印に使う。
  // 上の1行(SyncStatus.svelte)と同じく、送っている途中(すぐ終わる)は含めない。書くたびに印が一瞬出て、ちらつかないように
  isWaiting(id: string): boolean {
    return (!online || failing) && pendingIds.has(id);
  },

  async refresh(): Promise<void> {
    pendingIds = new Set(await getOutboxIds());
  },

  setFailing(value: boolean): void {
    failing = value;
  },
};
