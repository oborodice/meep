<script lang="ts">
  import { waitsForUser } from "#shared/api";
  import Icon from "../../ui/Icon.svelte";
  import { tooltip } from "../../ui/tooltip";
  import { loadImage } from "../load";
  import { imageFileName, saveImage } from "./save-image";

  // 大きく見る画面で、今出している画像(メモに添付した画像)を端末に保存するボタン。保存するのは、縮めて保存した大きい画像
  // (元の写真は残していないため)。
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
    loadImage(memoId, id, "large")
      .then(
        (image) => {
          if (!stale) blob = image ?? null;
        },
        (error) => {
          if (!waitsForUser(error)) console.error(error);
        },
      )
      .finally(() => {
        if (!stale) loading = false;
      });
    return () => {
      stale = true;
    };
  });

  function onclick() {
    if (blob) void saveImage(blob, imageFileName(blob.type));
  }
</script>

<!-- 閉じるボタンと同じ形にする。アイコンは、下向きの矢印と受け皿(ダウンロードでよく使う形)。
     読めるまでは押せなくする(disabled にはしない。app.css の .btn[aria-disabled="true"]。画像を移ると読み直すため)。
     読んでいる間は、読めなかったときと分けて、待っていることを読み上げに伝え、アイコンを回る印に替える(色だけでなく分かるように)。
     印は薄い色にせず(BusyLabel と同じ理由)、大きく見る画面の文字と同じ白にする -->
<button
  class="btn btn-circle"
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
    <Icon size="md">
      <path
        d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"
      />
    </Icon>
  {/if}
</button>
