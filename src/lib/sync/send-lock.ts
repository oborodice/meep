import { LARGE_TIMEOUT_MS } from "#shared/api";
import { withSendLock } from "#shared/send";
import { syncStatus } from "./sync-status.svelte";

// 送るロックをこれより長く待ったら、知らせる。1つの通信が続く長さの上限のため、遅い通信が1つあるだけでは知らせない。
// これより長いのは、ほかのタブ・Service Worker が、いくつもの通信に時間をかけている(画像を何枚も送っている等)か、
// ロックを持ったままブラウザに止められたタブがあるとき(止められている間は、通信を打ち切る時計も止まる)。
// どちらかは、このタブからは分からない
export const LONG_WAIT_MS = LARGE_TIMEOUT_MS;

// このタブで、ロックを待っている数と、持っているか
let waiting = 0;
let holding = false;
let timer: ReturnType<typeof setTimeout> | undefined;

// このタブが、送るロックを持っているか
export function holdsSendLock(): boolean {
  return holding;
}

// 待った長さを、初めから数え直す。このタブが持っている間は数えない
function restartWait(): void {
  clearTimeout(timer);
  syncStatus.setWaitingLong(false);
  if (waiting === 0 || holding) return;
  timer = setTimeout(() => syncStatus.setWaitingLong(true), LONG_WAIT_MS);
}

// 送るロックの中で task を行う(withSendLock。shared/send.ts)。長く待っている間は、同期の知らせ(SyncStatus.svelte)に出す。
// 待つのをやめてロックを奪うこと(steal)はしない。止められていたタブが動き出すと、2か所が同時に送ることになるため
export function inSendLock<T>(task: () => Promise<T>): Promise<T> {
  waiting += 1;
  if (waiting === 1) restartWait();
  return withSendLock(async () => {
    waiting -= 1;
    holding = true;
    restartWait();
    try {
      return await task();
    } finally {
      holding = false;
      restartWait();
    }
  });
}
