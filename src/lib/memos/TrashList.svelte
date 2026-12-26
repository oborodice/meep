<script lang="ts">
  import EmptyOrReceiving from "./EmptyOrReceiving.svelte";
  import { TRASH_DAYS } from "#shared/memo";
  import TrashCard from "./card/TrashCard.svelte";
  import IncrementalList from "./IncrementalList.svelte";
  import { memos } from "./memos.svelte";
  import { followCards } from "./card-list-focus";

  $effect.pre(followCards(() => memos.trashed));
</script>

<!-- ゴミ箱の中身。入れた時刻の新しい順に並べ、メモごとに戻す・完全に削除するができる -->
<EmptyOrReceiving list={memos.trashed} empty="ゴミ箱は空です。" />
{#if memos.trashed.length > 0}
  <p class="text-sm text-base-content/70">{TRASH_DAYS}日経過すると自動で完全に削除されます。</p>
  <IncrementalList items={memos.trashed}>
    {#snippet item(memo)}<TrashCard {memo} />{/snippet}
  </IncrementalList>
{/if}
