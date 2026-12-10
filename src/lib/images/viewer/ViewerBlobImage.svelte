<script lang="ts">
  import { onDestroy } from "svelte";

  // 大きく見る画面の画像1枚のうち、付ける前の画像(書く欄。まだ保存していない)。
  // 縮めた大きい画像を、そのまま出す。URL はこの1枚の間だけ持ち、消えるときに片付ける
  // onready: 絵を描けたら(読めなくても)呼ぶ(ViewerImage と同じ)
  let { blob, label, onready }: { blob: Blob; label: string; onready?: () => void } = $props();

  // 画像は、この1枚の間は変わらない(出す側が、画像ごとに作り直す)
  // svelte-ignore state_referenced_locally
  const url = URL.createObjectURL(blob);
  onDestroy(() => URL.revokeObjectURL(url));
</script>

<!-- 見た目と払うときの扱いは、付いている画像(ViewerImage)と揃える -->
<img
  class="size-full object-contain"
  src={url}
  alt={label}
  draggable="false"
  onload={() => onready?.()}
  onerror={() => onready?.()}
/>
