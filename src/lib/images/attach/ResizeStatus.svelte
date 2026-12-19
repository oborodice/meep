<script lang="ts">
  import LiveRegion from "../../LiveRegion.svelte";
  import type { Attachments } from "./attachments.svelte";
  import { RESULT_SHOWN_MS } from "../../sync/sync-status.svelte";

  // 画像を縮めていること・縮め終えたことの読み上げ。縮めていることは「画像を添付」のボタンの回る印で見せるため、文字は読み上げにだけ伝える。
  // ボタンとは分けて、いつも置いておく(カードでは、選んでいない間はボタンがなく、縮め始めると一緒に出るため。
  // 囲みごと出すと、読まれないことがある。LiveRegion.svelte)。
  // 縮め終えたら、そう伝える(読み上げでは、サムネイルが出たことに気付けないため)。付けられなかった画像は、ImageErrors が伝える。
  // 終えた知らせは、同期の結果と同じ時間で消す(残すと、後で見て回ったときに、カードの下で古い知らせを読むため)
  let { attachments }: { attachments: Attachments } = $props();

  let wasResizing = false;
  let done = $state(false);
  $effect(() => {
    const resizing = attachments.resizing;
    if (resizing === wasResizing) return;
    wasResizing = resizing;
    done = !resizing;
    if (resizing) return;
    const timer = setTimeout(() => (done = false), RESULT_SHOWN_MS);
    return () => clearTimeout(timer);
  });
</script>

<LiveRegion shown={attachments.resizing || done} class="sr-only">
  {attachments.resizing ? "画像を縮小しています…" : "画像の縮小が終わりました。"}
</LiveRegion>
