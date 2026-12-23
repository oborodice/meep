<script lang="ts">
  import DownloadIcon from "@lucide/svelte/icons/download";
  import Icon from "../../ui/Icon.svelte";
  import { tooltip } from "../../ui/tooltip";
  import { imageFileName, loadImageToSave, saveImage } from "./save-image";

  // 大きく見る画面で、今出している画像(メモに添付した画像)を端末に保存するボタン。
  // 押す前に画像を読んでおき、読めるまでは押せなくする(スマホの共有の画面は、押した直後でないと開けないため。
  // 押してから読むと、読む間に開けなくなることがある)
  let { memoId, id }: { memoId: string; id: string } = $props();

  let blob = $state<Blob | null>(null);
  let loading = $state(true);

  // 画像が替わったら(前へ・次へで移ったら)、読み直す。読んでいる途中に替わったら、前の画像は使わない
  $effect(() => {
    let stale = false;
    blob = null;
    loading = true;
    void loadImageToSave(memoId, id).then((image) => {
      if (stale) return;
      blob = image ?? null;
      loading = false;
    });
    return () => {
      stale = true;
    };
  });

  function onclick() {
    if (blob) void saveImage(blob, imageFileName(blob.type));
  }
</script>

<!-- 閉じるボタンと同じ形・大きさにする。
     読めるまでは押せなくする(disabled にはしない。app.css の、押せないボタンの決まり。画像を移ると読み直すため)。
     読んでいる間は、読めなかったときと分けて、待っていることを読み上げに伝え、アイコンを回る印に替える(色だけでなく分かるように)。
     印は薄い色にせず(BusyLabel と同じ理由)、大きく見る画面の文字と同じ白にする -->
<button
  class="btn btn-circle not-pointer-fine:size-touch"
  type="button"
  aria-label="ダウンロード"
  {@attach tooltip()}
  aria-disabled={!blob}
  aria-busy={loading}
  {onclick}
>
  {#if loading}
    <span class="loading loading-spinner loading-sm text-white" aria-hidden="true"></span>
  {:else}
    <Icon icon={DownloadIcon} size="md" />
  {/if}
</button>
