<script lang="ts">
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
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

  // 選んでいる間に、ほかの端末・タブで本文が短くなり、ボタンが消えるなら、カードの「画像を添付」(ゴミ箱のカードでは行)を選ぶ
  // (選択がページの頭に落ちると、カードから離れたことにもなるため)。
  // 本文は選ばない(ボタンに押そうとした Enter・Space が、本文に入るため)。消す前(画面を書き換える前)に選ぶ
  let button = $state<HTMLButtonElement>();
  $effect.pre(() => {
    if (!collapsible.long && button && document.activeElement === button)
      bodyOrPicker(cardBodyOf(card()), false)?.focus();
  });
</script>

<!-- 長い本文のカードで、全文を出す・折りたたむを切り替える。カードの本文の欄(CardBody)で使う。
     ほかのカードのボタンと同じくアイコンにする(下向きの山形で広げ、上向きで折りたたむ) -->
<!-- 名前は、ほかのボタンと同じく押すと何が起きるかにし、開いているかは別に伝えない(aria-expanded も付けると、
     「全て表示」と「展開」のように食い違って読まれ、紛らわしいため)。読み上げの名前には、どのメモかも入れる
     (削除のボタンと同じく、カードごとにあるため)。吹き出しの名前は、操作の名前だけ -->
{#if collapsible.long}
  {const action = $derived(collapsible.expanded ? "折りたたむ" : "全て表示")}
  <IconButton
    icon={ChevronDownIcon}
    label="{name}を{action}"
    title={action}
    size="sm"
    class={className}
    iconClass={{ "rotate-180": collapsible.expanded }}
    onclick={() => collapsible.toggle(card())}
    bind:element={button}
  />
{/if}
