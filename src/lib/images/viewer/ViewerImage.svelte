<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { LoadedImage } from "../loaded-image.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import LoadingMark from "./LoadingMark.svelte";

  // 大きく見る画面の画像1枚のうち、メモに添付した画像(ID で読む。付ける前の画像は ViewerBlobImage)。大きい画像を読み終えるまでは、サムネイル(ふつうはもう読んである)を引き伸ばして出しておき、長くかかれば、読んでいる印を重ねる。
  // 大きい画像を読めなければ(オフラインで端末にもない等)、サムネイルのまま、そう伝える(読み直しを頼まれたとき・次に開いたときに読み直す)
  // current: 今見ている画像か。大きく見る画面は、前後の画像も横に置いておく(払うと見えてくる)。
  // 前後の画像は読み上げず、読んでいること・読めなかったことも、見ている画像になってから伝える
  let {
    memoId,
    id,
    label,
    current,
  }: { memoId: string; id: string; label: string; current: boolean } = $props();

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
</script>

{#if url}
  <!-- マウスで払うときに、画像そのものを持ち上げて運ぶ動き(ドラッグ)にならないように -->
  <img
    class="size-full object-contain"
    src={url}
    alt={label}
    aria-hidden={!current}
    draggable="false"
  />
{/if}
<!-- 読めなかった後に読み直している間は、出さない(読めなかった知らせを出したままのため。LoadedImage) -->
<LoadingMark loading={current && !large.url && !large.failed} />
<!-- 「大きい画像」は使う人には分からないため、読み込めなかったとだけ伝え、小さい画像(サムネイル)を出せているときは、そう添える -->
<LiveRegion shown={current && large.failed} urgent>
  <p class="absolute inset-x-4 bottom-4 mx-auto w-fit rounded-box bg-black/70 px-3 py-1 text-sm">
    画像を読み込めませんでした{url ? "（縮小版を表示しています）" : ""}。
  </p>
</LiveRegion>
