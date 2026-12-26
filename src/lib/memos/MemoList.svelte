<script lang="ts">
  import type { Memo } from "#shared/memo";
  import MemoCard from "./card/MemoCard.svelte";
  import EmptyMessage from "./EmptyMessage.svelte";
  import IncrementalList from "./IncrementalList.svelte";
  import { memos } from "./memos.svelte";
  import { followCards } from "./card-list-focus";
  import { followTypedMemo } from "./TypedMemoGone.svelte";

  // list: 並べるメモ。empty: メモがないときに伝える文言
  let { list, empty }: { list: readonly Memo[]; empty: string } = $props();

  $effect.pre(followCards(() => list));
  $effect.pre(followTypedMemo(() => list));
</script>

<!-- メモがないときの表示は、端末の保存から読み終えてから出す(読み込みの間に一瞬出ないように) -->
{#if list.length > 0}
  <IncrementalList items={list}>
    {#snippet item(memo)}<MemoCard {memo} />{/snippet}
  </IncrementalList>
{:else if memos.loaded}
  <EmptyMessage text={empty} />
{/if}
