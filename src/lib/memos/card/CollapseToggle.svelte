<script lang="ts">
  import type { ClassValue } from "svelte/elements";
  import IconButton from "../../ui/IconButton.svelte";
  import { bodyOrPicker, cardBodyOf } from "../card-list-focus";
  import type { Collapsible } from "./collapsible.svelte";

  // card: たたんだときに、画面の外に出た頭まで戻すカード。name: どのメモか(memoName。読み上げの名前に入れる)
  let {
    collapsible,
    card,
    name,
    class: className,
  }: {
    collapsible: Collapsible;
    card: () => HTMLElement;
    name: string;
    class?: ClassValue;
  } = $props();

  // 選んでいる間に、ほかの端末・タブで本文が短くなり、ボタンが消えるなら、カードの本文(スマホでは「画像を添付」。card-list-focus.ts)を選ぶ
  // (選択がページの頭に落ちると、カードから離れたことにもなるため)。消す前(画面を書き換える前)に選ぶ
  let button = $state<HTMLButtonElement>();
  $effect.pre(() => {
    if (!collapsible.long && button && document.activeElement === button)
      bodyOrPicker(cardBodyOf(card()))?.focus();
  });
</script>

<!-- 長い本文のカードで、全文を出す・折りたたむを切り替える。カードの本文の欄(CardBody)で使う。
     ほかのカードのボタンと同じくアイコンにする(下向きの山形で広げ、上向きで折りたたむ) -->
<!-- 名前は、ほかのボタンと同じく押すと何が起きるかにし、開いているかは別に伝えない(aria-expanded も付けると、
     「全て表示」と「展開」のように食い違って読まれ、紛らわしいため)。読み上げの名前には、どのメモかも入れる
     (削除のボタンと同じく、カードごとにあるため)。吹き出しの名前は、操作の名前だけ。
     指で触る端末(スマホ)で広げる押せる所(IconButton の sm)は、上へは 4px、下へは 8px にずらす
     (本文の欄との間が 4px、下の画像・ボタンの列との間が 8px のため。上下に 6px ずつでは、本文の欄に掛かる) -->
{#if collapsible.long}
  {@const action = collapsible.expanded ? "折りたたむ" : "全て表示"}
  <IconButton
    label="{name}を{action}"
    title={action}
    size="sm"
    class={["not-pointer-fine:before:-top-1.25 not-pointer-fine:before:-bottom-2.25", className]}
    iconClass={{ "rotate-180": collapsible.expanded }}
    onclick={() => collapsible.toggle(card())}
    bind:element={button}
  >
    <path d="m6 9 6 6 6-6" />
  </IconButton>
{/if}
