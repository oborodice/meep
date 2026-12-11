<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { memos } from "./memos.svelte";

  function undo() {
    memos.undoTrash();
  }
</script>

<!-- ゴミ箱に入れた直後だけ、画面の下に出す。押せばゴミ箱から戻す(数秒で消える。その後もゴミ箱から戻せる)。
     続けて入れたときは、メモごとに出し直し、新しく入れたことが分かるようにする(ここで戻せるのは直前の1つだけ)。
     動きを減らす設定の端末では、動かさずに出す -->
{#if memos.justTrashed}
  <div class="toast toast-center">
    {#key memos.justTrashed}
      <div
        class="alert"
        role="status"
        in:fly|global={{ y: 16, duration: prefersReducedMotion.current ? 0 : 200 }}
      >
        <span>ゴミ箱に移動しました。</span>
        <button class="btn btn-sm" type="button" onclick={undo}>元に戻す</button>
      </div>
    {/key}
  </div>
{/if}
