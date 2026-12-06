<script lang="ts">
  import type { Collapsible } from "./collapsible.svelte";

  // card: たたんだときに、画面の外に出た頭まで戻すカード
  let {
    collapsible,
    card,
    class: className = "",
  }: { collapsible: Collapsible; card: () => HTMLElement; class?: string } = $props();
</script>

<!-- 長い本文のカードで、全文を出す・たたむを切り替える。すべてのメモのカードとゴミ箱のカードで使う -->
{#if collapsible.long}
  <button
    class={["btn btn-ghost btn-xs", className]}
    type="button"
    aria-expanded={collapsible.expanded}
    onclick={() => collapsible.toggle(card())}
  >
    {collapsible.expanded ? "たたむ" : "すべて表示"}
  </button>
{/if}
