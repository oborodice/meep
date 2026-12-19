<script lang="ts">
  import IconButton from "../../IconButton.svelte";
  import { cardBodyOf } from "../trash-focus";
  import type { Collapsible } from "./collapsible.svelte";

  // card: たたんだときに、画面の外に出た頭まで戻すカード
  let {
    collapsible,
    card,
    class: className = "",
  }: { collapsible: Collapsible; card: () => HTMLElement; class?: string } = $props();

  // 選んでいる間に、ほかの端末・タブで本文が短くなり、ボタンが消えるなら、カードの本文を選ぶ
  // (選択がページの頭に落ちると、カードから離れたことにもなるため)。消す前(画面を書き換える前)に選ぶ
  let button = $state<HTMLButtonElement>();
  $effect.pre(() => {
    if (!collapsible.long && button && document.activeElement === button)
      cardBodyOf(card())?.focus();
  });
</script>

<!-- 長い本文のカードで、全文を出す・折りたたむを切り替える。カードの本文の欄(CardBody)で使う。
     ほかのカードのボタンと同じくアイコンにする(下向きの山形で広げ、上向きで折りたたむ) -->
{#if collapsible.long}
  {@const label = collapsible.expanded ? "折りたたむ" : "全て表示"}
  <IconButton
    {label}
    size="sm"
    class={className}
    iconClass={{ "rotate-180": collapsible.expanded }}
    aria-expanded={collapsible.expanded}
    onclick={() => collapsible.toggle(card())}
    bind:element={button}
  >
    <path d="m6 9 6 6 6-6" />
  </IconButton>
{/if}
