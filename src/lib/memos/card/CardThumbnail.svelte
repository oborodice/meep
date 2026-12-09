<script lang="ts">
  import { onDestroy } from "svelte";
  import { LoadedImage } from "../../images/loaded-image.svelte";
  import { observeNear } from "../../near";

  // カードのサムネイル1枚。枠いっぱいに、はみ出た分を切って出す(枠は並べる側が作る)。読み終えるまでは何も出さない
  let { id, label }: { id: string; label: string } = $props();

  // 画像の ID は、このサムネイルの間は変わらない(並べる側が ID ごとに作り分ける)
  // svelte-ignore state_referenced_locally
  const thumbnail = new LoadedImage(id, "thumb");
  onDestroy(() => thumbnail.dispose());

  // 画面に近づいたら(画面の上下の端から1画面分の所まで来たら)読む。離れてまた近づいたときも呼び、まだ出ていなければ読み直す
  const watch = (element: Element) => observeNear(element, "100% 0px", () => void thumbnail.load());
</script>

<div class="size-full" {@attach watch}>
  {#if thumbnail.url}
    <img class="size-full object-cover" src={thumbnail.url} alt={label} />
  {/if}
</div>
