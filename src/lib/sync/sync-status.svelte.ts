import { countOutbox } from "#shared/db";

// 同期の状態。画面に「送れていないメモがあるか」を出すために使う(SyncStatus.svelte)。
// 数え直す・失敗を記録するのは、送る処理(sync.ts)が行う

let pending = $state(0);
let online = $state(navigator.onLine);
let failing = $state(false);

addEventListener("online", () => (online = true));
addEventListener("offline", () => (online = false));

export const syncStatus = {
  // 送信待ちの件数(ほかのタブ・Service Worker が送った分は、次に数え直したときに反映される)
  get pending(): number {
    return pending;
  },
  // ブラウザがオンラインと見ているか
  get online(): boolean {
    return online;
  },
  // 前回送ったときに失敗したか(ログインが要るときは含めない)
  get failing(): boolean {
    return failing;
  },

  async refresh(): Promise<void> {
    pending = await countOutbox();
  },

  setFailing(value: boolean): void {
    failing = value;
  },
};
