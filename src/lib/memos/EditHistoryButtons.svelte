<script lang="ts">
  import IconButton from "../ui/IconButton.svelte";
  import { keepFocus } from "../focus/keep-focus";
  import type { EditHistory } from "./edit-history.svelte";

  // 本文の「取り消し」「やり直し」のボタン(曲がった矢印)。書く欄とカードで、「画像を添付」の右に置く。
  // 戻せるものがなければ、押せない見た目にし、押しても何もしない(IconButton の inactive)
  let { history }: { history: EditHistory } = $props();
</script>

<!-- 押しても入力欄を選んだままにする(続けて打てるように。カードでは、入力欄から離れるとボタンごと隠れるため) -->
{#snippet button(label: string, enabled: boolean, onclick: () => void, head: string, curve: string)}
  <IconButton {label} size="md" inactive={!enabled} onpointerdown={keepFocus} {onclick}>
    <path d={head} /><path d={curve} />
  </IconButton>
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
