<script module lang="ts">
  import { ShownFor } from "../shown-for.svelte";

  // 操作の結果(メモの追加・復元・完全に削除・カテゴリの削除・画像の削除)を、読み上げだけに伝える。
  // 押したボタンが消える操作もあり、消える所の中に囲みを置くと、囲みごと消えて読まれないため、
  // アプリに1つだけ置いた囲み(Notices.svelte)で読む。
  // 続けて同じ操作をしたら、同じ文でも読むよう、知らせるごとに入れ直す(count)。
  // 同期の結果と同じ時間で消す(残すと、後で見て回ったときに、古い知らせを読むため)
  let text = $state("");
  let count = $state(0);
  const shown = new ShownFor();

  export function announce(message: string): void {
    text = message;
    count++;
    shown.show();
  }
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import LiveRegion from "./LiveRegion.svelte";

  onDestroy(() => shown.hide());
</script>

<LiveRegion shown={shown.shown} class="sr-only">
  {#key count}<span>{text}</span>{/key}
</LiveRegion>
