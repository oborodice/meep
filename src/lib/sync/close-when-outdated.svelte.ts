import { syncStatus } from "./sync-status.svelte";

// 画面が古くなったら、開いている dialog を閉じる。開いた所ごと止まり(inert)、閉じたときに選択を戻す先を選べず、ページの頭に落ちるため。
// 止める前に閉じ、開いたボタンに選択を戻して、止めた所を選んでいたときと同じく選び直させる(SyncStatus.svelte)。
// 部品の初期化の中で呼ぶ。描く前(bind:this の前)にも動くため、dialog はまだないことがある
export function closeWhenOutdated(dialog: () => HTMLDialogElement | undefined): void {
  $effect.pre(() => {
    if (syncStatus.outdated) dialog()?.close();
  });
}
