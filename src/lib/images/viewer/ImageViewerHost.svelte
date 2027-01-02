<script lang="ts">
  import { onDestroy } from "svelte";
  import { announce } from "../../ui/Announcer.svelte";
  import LoadingMark from "./LoadingMark.svelte";
  import { viewer } from "./viewer.svelte";

  // これが消えるとき(サインイン画面に切り替わった等)は、閉じたことにする(戻ったときに、勝手に開き直さないように)
  onDestroy(viewer.close);

  // 大きく見る画面は、初めて開くときに読み込む(開くときに読む画面のサイズに入れないため)。
  // 読み込めなければ(デプロイの後に、古い画面が消えたファイルを読もうとした等)、記録し、できなかったと画面と読み上げに伝えて、閉じた状態に戻す
  // (開いたままだと、もう一度押しても読み込み直さないため。閉じれば、次に押したときに読み込み直す)。
  // 直し方は書かない(通信の失敗なら押し直せばよいが、デプロイの後は、新しいバージョンの知らせが出るため)
  let ImageViewer: typeof import("./ImageViewer.svelte").default | undefined = $state();
  $effect(() => {
    if (viewer.current && !ImageViewer) {
      import("./ImageViewer.svelte").then(
        (module) => (ImageViewer = module.default),
        (error: unknown) => {
          console.error(error);
          // 読み込んでいる間に続けて押すと、押した数だけ失敗が届くため、初めの1回だけ伝える
          if (!viewer.current) return;
          announce("画像を拡大表示できませんでした。", { onScreen: true });
          viewer.close();
        },
      );
    }
  });
</script>

<!-- 読み込みが長くかかれば、絵が出る画面の真ん中に、待っている印を出す(押したことが分かるように)。印のほかは後ろのページのままで、押しも後ろに届く。
     読み上げの囲みは、読み込む前から置いておく(LiveRegion)。読み込めた後は、もう出すことがない -->
{#if !ImageViewer}
  <div class="pointer-events-none fixed inset-0">
    <LoadingMark loading={viewer.current !== null} />
  </div>
{:else if viewer.current}
  {const { items, start } = $derived(viewer.current)}
  <ImageViewer {items} {start} onclose={viewer.close} />
{/if}
