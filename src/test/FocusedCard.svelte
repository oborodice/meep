<script lang="ts">
  import type { CardFocus } from "../lib/memos/card/card-focus.svelte";

  // 見張りを付けたカードを、Svelte に出させる(shown を false にすると、Svelte がカードを片付ける)
  let { focus, shown }: { focus: CardFocus; shown: boolean } = $props();
</script>

{#if shown}
  <article {@attach focus.attach}><button>カードのボタン</button></article>
{/if}
