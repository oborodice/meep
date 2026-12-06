<script lang="ts">
  import { TRASH_DAYS, type Memo } from "#shared/memo";
  import TrashCard from "./card/TrashCard.svelte";
  import { memos } from "./memos.svelte";

  // 完全に削除するかを確かめているメモ
  let target = $state<Memo | null>(null);
  let dialog: HTMLDialogElement;

  function ask(memo: Memo) {
    target = memo;
    dialog.showModal();
  }

  function deleteTarget() {
    if (target) memos.deleteForever(target.id);
    dialog.close();
  }
</script>

<!-- ゴミ箱の中身。入れた時刻の新しい順に並べ、メモごとに戻す・完全に削除するができる -->
{#if memos.trashed.length > 0}
  <p class="text-sm text-base-content/70">{TRASH_DAYS}日たつと完全に削除されます</p>
  <ul class="space-y-2">
    {#each memos.trashed as memo (memo.id)}
      <li><TrashCard {memo} ondelete={() => ask(memo)} /></li>
    {/each}
  </ul>
{:else if memos.loaded}
  <p class="text-sm text-base-content/70">ゴミ箱は空です</p>
{/if}

<!-- 完全に削除は取り消せないため、確かめてから消す。開いたときは「キャンセル」を選んだ状態にする(うっかり消さないように)。
     Esc・外側を押したときも、キャンセルと同じく閉じる -->
<dialog
  class="modal"
  aria-labelledby="delete-forever-title"
  bind:this={dialog}
  onclose={() => (target = null)}
>
  <div class="modal-box">
    <p id="delete-forever-title">完全に削除します。元に戻せません</p>
    <div class="modal-action">
      <form method="dialog">
        <button class="btn">キャンセル</button>
      </form>
      <button class="btn btn-error" type="button" onclick={deleteTarget}>完全に削除</button>
    </div>
  </div>
  <form method="dialog" class="modal-backdrop">
    <button tabindex="-1">閉じる</button>
  </form>
</dialog>
