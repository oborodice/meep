<script lang="ts">
  import LiveRegion from "../ui/LiveRegion.svelte";
  import { route } from "./route.svelte";
  import { pathOf } from "./routes";
  import { ShownFor } from "../shown-for.svelte";
  import { MOVED_MESSAGE, takeMoved } from "../categories/deleted-elsewhere";

  let { title }: { title: string } = $props();

  // 画面を移ったら、その画面の名前を読み上げる(見えない人にも、移ったと分かるように)。選んでいる場所は動かさない。
  // 開いたときは読まない(移ったのではないため)。同じ画面のまま名前が変わったとき(カテゴリの名前の変更)も読まない。
  // 読んだ名前は、同期の結果と同じ時間で消す(残すと、上の列を見て回ったときに名前を2度読み、名前を変えた後は古い名前を読むため)。
  // 消す予定は、移った所で取り直す(同じ画面のまま変わったときに取りやめると、消えずに残るため)。
  // 見ていたカテゴリがほかで消されて移ったときは、名前の代わりに訳を読む(勝手に移ったため。画面の名前も文に含む)
  // 操作の結果の知らせ(Announcer.svelte)とは別の囲みで読む。開いているカテゴリを消すと、「カテゴリを削除しました。」と
  // 画面の名前を同時に知らせ、1つの囲みでは、後の文に替わって片方しか読まれないため
  let announced = $state("");
  const announcement = new ShownFor();
  let shownPath = pathOf(route.current);
  $effect(() => {
    const path = pathOf(route.current);
    if (path === shownPath) return;
    shownPath = path;
    announced = takeMoved() ? MOVED_MESSAGE : title;
    announcement.show();
  });
  $effect(() => () => announcement.hide());
</script>

<LiveRegion shown={announcement.shown} class="sr-only">{announced}</LiveRegion>
