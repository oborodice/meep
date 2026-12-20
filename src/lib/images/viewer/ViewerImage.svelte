<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { LoadedImage } from "../loaded-image.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";

  // 大きく見る画面の画像1枚のうち、メモに添付した画像(ID で読む。付ける前の画像は ViewerBlobImage)。大きい画像を読み終えるまでは、サムネイル(ふつうはもう読んである)を引き伸ばして出しておく。
  // 大きい画像を読めなければ(オフラインで端末にもない等)、サムネイルのまま、そう伝える(読み直しを頼まれたとき・次に開いたときに読み直す)
  // onready: 出せる状態になったら呼ぶ(絵を描けた、または、どちらも読めず「読めませんでした」を出した)。
  // 大きく見る画面が、移る前の画像をそれまで出しておくために使う
  let {
    memoId,
    id,
    label,
    onready,
  }: { memoId: string; id: string; label: string; onready: () => void } = $props();

  // 画像の ID(と付いているメモ)は、この1枚の間は変わらない(出す側が、画像ごとに作り直す)
  // svelte-ignore state_referenced_locally
  const thumb = new LoadedImage(memoId, id, "thumb");
  // svelte-ignore state_referenced_locally
  const large = new LoadedImage(memoId, id, "large");

  // 開いたときと、読み直しを頼まれたとき(retries)に読む
  $effect(() => {
    void thumb.retries;
    untrack(() => void thumb.load());
  });
  $effect(() => {
    void large.retries;
    untrack(() => void large.load());
  });
  onDestroy(() => {
    thumb.dispose();
    large.dispose();
  });

  const url = $derived(large.url ?? thumb.url);

  $effect(() => {
    if (thumb.failed && large.failed) onready();
  });
</script>

{#if url}
  <!-- マウスで払うときに、画像そのものを持ち上げて運ぶ動き(ドラッグ)にならないように -->
  <img class="size-full object-contain" src={url} alt={label} draggable="false" onload={onready} />
{/if}
<!-- 「大きい画像」は使う人には分からないため、読み込めなかったとだけ伝え、小さい画像(サムネイル)を出せているときは、そう添える -->
<LiveRegion shown={large.failed} urgent>
  <p class="absolute bottom-4 rounded-box bg-black/70 px-3 py-1 text-sm">
    画像を読み込めませんでした{url ? "（縮小版を表示しています）" : ""}。
  </p>
</LiveRegion>
