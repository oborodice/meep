<script lang="ts">
  import { memos } from './memos.svelte'
</script>

<!-- 削除した直後だけ、画面の下に出す。押せば戻せる(数秒で消え、削除が確定する) -->
{#if memos.removed}
  <div class="toast toast-center">
    <div class="alert" role="status">
      <span>メモを削除しました</span>
      <button class="btn btn-sm" type="button" onclick={() => memos.undoRemove()}>元に戻す</button>
    </div>
  </div>
{/if}
