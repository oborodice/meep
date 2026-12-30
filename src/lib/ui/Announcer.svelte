<script module lang="ts">
  import { ShownFor } from "../shown-for.svelte";

  // 操作の結果(メモの追加・復元・完全に削除・空のメモの削除・カテゴリの追加と名前の変更・削除・書く欄の画像の削除・カードの画像を元に戻したこと・カードが消えた後の画像の添付・本文の取り消しとやり直し・画像を拡大表示できなかったこと・ほかの知らせの裏に隠れた同期の結果)を、読み上げに伝える。
  // 見て分かる操作がほとんどのため、ふだんは見せない。見ても分からない結果(戻したメモの行き先等)は、onScreen で、
  // 画面の下の知らせとしても出す(読み上げの囲みは同じため、2度は読まれない)。
  // 押したボタンが消える操作もあり、消える所の中に囲みを置くと、囲みごと消えて読まれないため、
  // アプリに1つだけ置いた囲み(Notices.svelte)で読む。
  // 続けて同じ操作をしたら、同じ文でも読むよう、知らせるごとに入れ直す(count)。
  // 同期の結果と同じ時間で消す(残すと、後で見て回ったときに、古い知らせを読むため)
  let text = $state("");
  let count = $state(0);
  let onScreen = $state(false);
  let region = $state<HTMLElement>();
  const shown = new ShownFor();

  // background: 今した操作の結果ではないこと(待っていた画像の添付が終わった等)。画面に出している知らせがあれば、それを残して、伝えない
  // (画面にも出すのは、ほかに分かる所のない結果で、途中で消すと分からなくなるため)
  export function announce(
    message: string,
    options: { onScreen?: boolean; background?: boolean } = {},
  ): void {
    if (options.background && shown.shown && onScreen) return;
    text = message;
    onScreen = options.onScreen ?? false;
    count++;
    shown.showWhenReadable(region);
  }
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import LiveRegion, { NOTICE_BOX } from "./LiveRegion.svelte";

  onDestroy(() => shown.hide());
</script>

<!-- 画面に出すときは、ほかの知らせの上に積む。下に積むと、出て消えるたびに、上の知らせのボタン(「元に戻す」等)が
     上下にずれて押し損なうため(ほかの知らせより幅が広いと、積む囲みごと広がり、左右にはずれる)。メモの名前が入ることもあり、空白のない長い名前もはみ出さないよう、どこでも折り返す -->
<LiveRegion shown={shown.shown} class={onScreen ? "-order-1" : "sr-only"} bind:element={region}>
  {#key count}<div class={onScreen ? [NOTICE_BOX, "wrap-anywhere"] : undefined}>{text}</div>{/key}
</LiveRegion>
