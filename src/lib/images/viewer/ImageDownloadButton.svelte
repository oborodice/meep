<script lang="ts">
  import DownloadIcon from "@lucide/svelte/icons/download";
  import IconButton from "../../ui/IconButton.svelte";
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

<!-- 読めるまでは押せなくする。読んでいる間は、読めなかったときと分けて、待っていることを伝える -->
<IconButton
  icon={DownloadIcon}
  label="ダウンロード"
  size="md"
  variant="viewer"
  inactive={!blob}
  busy={loading}
  {onclick}
/>
