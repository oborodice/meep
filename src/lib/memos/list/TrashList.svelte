<script lang="ts">
  import EmptyMessage from "./EmptyMessage.svelte";
  import { TRASH_DAYS } from "#shared/memo";
  import TrashCard from "../card/TrashCard.svelte";
  import IncrementalList from "./IncrementalList.svelte";
  import { memos } from "../memos.svelte";
  import { followCards } from "../card-list-focus";

  $effect.pre(followCards(() => memos.trashed));
</script>

<!-- ゴミ箱の中身。入れた時刻の新しい順に並べ、メモごとに戻す・完全に削除するができる。
     空だと伝えるのは、端末から読み、サーバのメモを一度でも受け取り終えてから(理由は MemoList.svelte) -->
{#if memos.trashed.length > 0}
  <p class="text-sm text-base-content/70">{TRASH_DAYS}日経過すると自動で完全に削除されます。</p>
  <IncrementalList items={memos.trashed} arrivals={memos.arrivals}>
    {#snippet item(memo)}<TrashCard {memo} />{/snippet}
  </IncrementalList>
{:else if memos.loaded && memos.received}
  <EmptyMessage text="ゴミ箱は空です。" />
{/if}
