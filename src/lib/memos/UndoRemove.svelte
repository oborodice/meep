<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { memos } from "./memos.svelte";

  function undo() {
    memos.undoRemove();
  }
</script>

<!-- 削除した直後だけ、画面の下に出す。押せば戻せる(数秒で消え、削除が確定する)。
     続けて消したときは、消したメモごとに出し直し、新しく消したことが分かるようにする(戻せるのは直前の1つだけ)。
     動きを減らす設定の端末では、動かさずに出す -->
{#if memos.removed}
  <div class="toast toast-center">
    {#key memos.removed.id}
      <div
        class="alert"
        role="status"
        in:fly|global={{ y: 16, duration: prefersReducedMotion.current ? 0 : 200 }}
      >
        <span>メモを削除しました</span>
        <button class="btn btn-sm" type="button" onclick={undo}>元に戻す</button>
      </div>
    {/key}
  </div>
{/if}
