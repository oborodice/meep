<script lang="ts">
  import { onDestroy } from "svelte";

  // 大きく見る画面の画像1枚のうち、付ける前の画像(書く欄。まだ保存していない)。
  // 縮めた大きい画像を、そのまま出す。URL はこの1枚の間だけ持ち、消えるときに片付ける
  // current: 今見ている画像か(前後の画像は読み上げない。ViewerImage と同じ)
  let { blob, label, current }: { blob: Blob; label: string; current: boolean } = $props();

  // 画像は、この1枚の間は変わらない(出す側が、画像ごとに作り直す)
  // svelte-ignore state_referenced_locally
  const url = URL.createObjectURL(blob);
  onDestroy(() => URL.revokeObjectURL(url));
</script>

<!-- 見た目と払うときの扱いは、添付した画像(ViewerImage)と揃える -->
<img
  class="size-full object-contain"
  src={url}
  alt={label}
  aria-hidden={!current}
  draggable="false"
/>
