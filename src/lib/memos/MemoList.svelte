<script lang="ts">
  import type { Memo } from "#shared/memo";
  import MemoCard from "./card/MemoCard.svelte";
  import { memos } from "./memos.svelte";

  // list: 並べるメモ。empty: メモがないときに伝える文言
  let { list, empty }: { list: readonly Memo[]; empty: string } = $props();
</script>

<!-- メモがないときの表示は、端末の保存から読み終えてから出す(読み込みの間に一瞬出ないように) -->
{#if list.length > 0}
  <ul class="space-y-2">
    {#each list as memo (memo.id)}
      <li><MemoCard {memo} /></li>
    {/each}
  </ul>
{:else if memos.loaded}
  <p class="text-sm text-base-content/70">{empty}</p>
{/if}
