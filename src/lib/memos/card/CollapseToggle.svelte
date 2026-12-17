<script lang="ts">
  import Icon from "../../Icon.svelte";
  import type { Collapsible } from "./collapsible.svelte";

  // card: たたんだときに、画面の外に出た頭まで戻すカード
  let {
    collapsible,
    card,
    class: className = "",
  }: { collapsible: Collapsible; card: () => HTMLElement; class?: string } = $props();
</script>

<!-- 長い本文のカードで、全文を出す・折りたたむを切り替える。カードの本文の欄(CardBody)で使う。
     ほかのカードのボタンと同じくアイコンにし(下向きの山形で広げ、上向きで折りたたむ)、
     何をするかは、読み上げとマウスを重ねたとき(title)に名前で伝える -->
{#if collapsible.long}
  {@const label = collapsible.expanded ? "折りたたむ" : "全て表示"}
  <button
    class={["btn btn-square btn-ghost btn-sm", className]}
    type="button"
    aria-label={label}
    title={label}
    aria-expanded={collapsible.expanded}
    onclick={() => collapsible.toggle(card())}
  >
    <Icon size="sm" class={{ "rotate-180": collapsible.expanded }}>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  </button>
{/if}
