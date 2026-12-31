<script lang="ts">
  import type { Memo } from "#shared/memo";
  import MemoCard from "../card/MemoCard.svelte";
  import EmptyMessage from "./EmptyMessage.svelte";
  import IncrementalList from "./IncrementalList.svelte";
  import { memos } from "../memos.svelte";
  import { followCards } from "../card-list-focus";
  import { followTypedMemo } from "../TypedMemoGone.svelte";

  // list: 並べるメモ。empty: メモがないときに伝える文言
  let { list, empty }: { list: readonly Memo[]; empty: string } = $props();

  $effect.pre(followCards(() => list));
  $effect.pre(followTypedMemo(() => list));
</script>

<!-- メモがないときの表示は、端末の保存から読み終えてから出す(読み込みの間に一瞬出ないように)。
     サーバのメモを一度も受け取り終えていない間(新しい端末)も、出さない(メモが消えたと思われないように)。受け取っていることは、同期の知らせ(SyncStatus.svelte)が伝える -->
{#if list.length > 0}
  <IncrementalList items={list} arrivals={memos.arrivals}>
    {#snippet item(memo)}<MemoCard {memo} />{/snippet}
  </IncrementalList>
{:else if memos.loaded && memos.received}
  <EmptyMessage text={empty} />
{/if}
