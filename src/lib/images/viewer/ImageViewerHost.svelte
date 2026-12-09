<script lang="ts">
  import { onDestroy } from "svelte";
  import { viewer } from "./viewer.svelte";

  // これが消えるとき(ログイン画面に切り替わった等)は、閉じたことにする(戻ったときに、勝手に開き直さないように)
  onDestroy(viewer.close);
</script>

<!-- 大きく見る画面は、開くときに初めて読み込む(開くときに読む画面のサイズに入れないため) -->
{#if viewer.current}
  {@const { images, start } = viewer.current}
  {#await import("./ImageViewer.svelte") then { default: ImageViewer }}
    <ImageViewer {images} {start} onclose={viewer.close} />
  {/await}
{/if}
