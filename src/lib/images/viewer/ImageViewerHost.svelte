<script lang="ts">
  import { onDestroy } from "svelte";
  import { viewer } from "./viewer.svelte";

  // これが消えるとき(サインイン画面に切り替わった等)は、閉じたことにする(戻ったときに、勝手に開き直さないように)
  onDestroy(viewer.close);

  // 大きく見る画面は、初めて開くときに読み込む(開くときに読む画面のサイズに入れないため)。
  // 読み込めなければ(デプロイの後に、古い画面が消えたファイルを読もうとした等)、記録して閉じた状態に戻す
  // (開いたままだと、もう一度押しても読み込み直さないため。閉じれば、次に押したときに読み込み直す)
  let ImageViewer: typeof import("./ImageViewer.svelte").default | undefined = $state();
  $effect(() => {
    if (viewer.current && !ImageViewer) {
      import("./ImageViewer.svelte").then(
        (module) => (ImageViewer = module.default),
        (error: unknown) => {
          console.error(error);
          viewer.close();
        },
      );
    }
  });
</script>

{#if viewer.current && ImageViewer}
  {@const { items, start } = viewer.current}
  <ImageViewer {items} {start} onclose={viewer.close} />
{/if}
