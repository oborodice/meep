<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { LoadedImage } from "../loaded-image.svelte";

  // 大きく見る画面の画像1枚のうち、メモに付いている画像(ID で読む。付ける前の画像は ViewerBlobImage)。大きい画像を読み終えるまでは、サムネイル(ふつうはもう読んである)を引き伸ばして出しておく。
  // 大きい画像を読めなければ(オフラインで端末にもない等)、サムネイルのまま、そう伝える(次に開いたときに読み直す)
  let { id, label }: { id: string; label: string } = $props();

  // 画像の ID は、この1枚の間は変わらない(出す側が、画像ごとに作り直す)
  // svelte-ignore state_referenced_locally
  const thumb = new LoadedImage(id, "thumb");
  // svelte-ignore state_referenced_locally
  const large = new LoadedImage(id, "large");

  onMount(() => {
    void thumb.load();
    void large.load();
  });
  onDestroy(() => {
    thumb.dispose();
    large.dispose();
  });

  const url = $derived(large.url ?? thumb.url);
</script>

{#if url}
  <!-- マウスで払うときに、画像そのものを持ち上げて運ぶ動き(ドラッグ)にならないように -->
  <img class="size-full object-contain" src={url} alt={label} draggable="false" />
{/if}
{#if large.failed}
  <p class="absolute bottom-4 rounded-box bg-black/70 px-3 py-1 text-sm" role="alert">
    大きい画像を読めませんでした
  </p>
{/if}
