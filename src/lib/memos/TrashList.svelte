<script lang="ts">
  import EmptyMessage from "./EmptyMessage.svelte";
  import { TRASH_DAYS, type Memo } from "#shared/memo";
  import ConfirmDialog from "../ConfirmDialog.svelte";
  import TrashCard from "./card/TrashCard.svelte";
  import IncrementalList from "./IncrementalList.svelte";
  import { memos } from "./memos.svelte";

  // 完全に削除するかを確かめているメモ
  let target: Memo | null = null;
  let confirmDialog: ConfirmDialog;

  function ask(memo: Memo) {
    target = memo;
    confirmDialog.open();
  }

  function deleteTarget() {
    if (target) memos.deleteForever(target.id);
  }
</script>

<!-- ゴミ箱の中身。入れた時刻の新しい順に並べ、メモごとに戻す・完全に削除するができる -->
{#if memos.trashed.length > 0}
  <p class="text-sm text-base-content/70">{TRASH_DAYS}日経過すると自動で完全に削除されます。</p>
  <IncrementalList items={memos.trashed}>
    {#snippet item(memo)}<TrashCard {memo} ondelete={() => ask(memo)} />{/snippet}
  </IncrementalList>
{:else if memos.loaded}
  <EmptyMessage text="ゴミ箱は空です。" />
{/if}

<!-- 完全に削除は取り消せないため、確かめてから消す -->
<ConfirmDialog
  bind:this={confirmDialog}
  message="完全に削除します。復元できません。"
  confirmLabel="完全に削除"
  onconfirm={deleteTarget}
/>
