<script lang="ts">
  import type { Memo } from "#shared/memo";
  import MemoCard from "./card/MemoCard.svelte";
  import EmptyOrReceiving from "./EmptyOrReceiving.svelte";
  import IncrementalList from "./IncrementalList.svelte";
  import { followCards } from "./card-list-focus";

  // list: 並べるメモ。empty: メモがないときに伝える文言
  let { list, empty }: { list: readonly Memo[]; empty: string } = $props();

  $effect.pre(followCards(() => list));
</script>

<EmptyOrReceiving {list} {empty} />
{#if list.length > 0}
  <IncrementalList items={list}>
    {#snippet item(memo)}<MemoCard {memo} />{/snippet}
  </IncrementalList>
{/if}
