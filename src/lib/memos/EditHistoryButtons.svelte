<script lang="ts">
  import Icon from "../Icon.svelte";
  import { keepFocus } from "../keep-focus";
  import type { EditHistory } from "./edit-history.svelte";

  // 本文の「取り消し」「やり直し」のボタン(曲がった矢印)。書く欄とカードで、「画像を添付」の右に置く。
  // 戻せるものがなければ、押せない見た目にする。disabled にはしない(押せないボタンは押すと入力欄から選択が外れ、
  // カードでは、ボタンごと隠れてしまうため。押しても何もしない)。daisyUI の押せない見た目(btn-disabled)は、
  // 押しても下へ素通りさせる(下の何もない所を押したことになり、選択が外れる)ため、押しを受けるよう戻す
  let { history }: { history: EditHistory } = $props();
</script>

<!-- 押しても入力欄を選んだままにする(続けて打てるように。カードでは、入力欄から離れるとボタンごと隠れるため) -->
{#snippet button(label: string, enabled: boolean, onclick: () => void, head: string, curve: string)}
  <button
    class={["btn btn-ghost btn-square btn-sm", !enabled && "btn-disabled pointer-events-auto"]}
    type="button"
    aria-label={label}
    title={label}
    aria-disabled={!enabled}
    onpointerdown={keepFocus}
    {onclick}
  >
    <Icon size="md"><path d={head} /><path d={curve} /></Icon>
  </button>
{/snippet}

<!-- 取り消しは左へ、やり直しは右へ曲がる矢印(矢じりと、曲がった線) -->
{@render button(
  "取り消し",
  history.canUndo,
  () => history.undo(),
  "M3 7v6h6",
  "M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13",
)}
{@render button(
  "やり直し",
  history.canRedo,
  () => history.redo(),
  "M21 7v6h-6",
  "M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7",
)}
