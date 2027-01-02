<script lang="ts">
  // 大きく見る画面の画像1枚の、絵そのもの。メモに添付した画像(ViewerImage)と、付ける前の画像(ViewerBlobImage)で、見た目と扱いを揃える。
  // current: 今見ている画像か(前後の画像は読み上げない)
  let { url, label, current }: { url: string; label: string; current: boolean } = $props();
</script>

<!-- マウスで払うときに、画像そのものを持ち上げて運ぶ動き(ドラッグ)にならないように -->
<img
  class="size-full object-contain"
  src={url}
  alt={label}
  aria-hidden={!current}
  draggable="false"
/>
