import { SECOND_MS } from "#shared/time";
import { session } from "../auth/session.svelte";
import { memos } from "../memos/memos.svelte";
import { syncStatus } from "./sync-status.svelte";

// 初めての受け取り(サーバのメモを、この端末で初めて、終わりまで受け取るまで)の様子。同期の知らせ(SyncStatus.svelte)と同期ボタン(SyncButton.svelte)が、
// 自動で受け取っていても、押して受け取っているのと同じ見た目にするために使う。受け取り終えた後の、自動の受け取りでは、長く受け取れないとき(syncStatus.receiveFailingLong)のほかは、何も出さない

// これより長くかかっているときだけ、受け取っていることを出す(メモが少なく回線が速いと、一瞬だけ出て消えるため。
// 失敗してからの受け取り直しが、すぐまた失敗するときに、ボタンがちらつかないためでもある)。
// 長さは、操作の流れが途切れずに待てるとされるもの(COUNT_DELAY_MS(sync.ts)と同じ)
export const RECEIVING_DELAY_MS = SECOND_MS;

// サインインが要る間は、受け取らないため数えない(サインインした直後に、待たずに出ないように)
const unfinished = $derived(memos.loaded && !memos.received && !session.signInRequired);
// 今の1回の受け取りが、長くかかっているか
let long = $state(false);
// 初めての受け取りについて、何か伝え始めたか。伝え始めたら、途中で状態が変わっても、待たずに次を出す(間で消えて、ちらつかないように)
let begun = $state(false);

$effect.root(() => {
  $effect(() => {
    if (!unfinished || !syncStatus.receiving) return;
    const timer = setTimeout(() => {
      long = true;
      begun = true;
    }, RECEIVING_DELAY_MS);
    return () => {
      clearTimeout(timer);
      long = false;
    };
  });
  $effect(() => {
    if (!unfinished) begun = false;
    else if (!syncStatus.online || syncStatus.receiveFailing) begun = true;
  });
});

export const firstReceipt = {
  // 知らせに出すこと。受け取り終えた・まだ伝えるほど待っていないなら null。
  // 失敗したら、次に受け取れるまで failing のまま(受け取り直すたびに文言が替わると、そのたびに読み上げるため)
  get state(): "offline" | "failing" | "receiving" | null {
    if (!unfinished) return null;
    if (!syncStatus.online) return "offline";
    if (syncStatus.receiveFailing) return "failing";
    return begun ? "receiving" : null;
  },
  // 同期ボタンを、押したときと同じく、同期している見た目にするか。次に受け取り直すのを待っている間・オフラインの間は、押せるままにする
  get busy(): boolean {
    if (!syncStatus.receiving) return false;
    return firstReceipt.state === "receiving" || (firstReceipt.state === "failing" && long);
  },
};
