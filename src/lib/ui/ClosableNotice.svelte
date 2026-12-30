<script lang="ts">
  import XIcon from "@lucide/svelte/icons/x";
  import type { Snippet } from "svelte";
  import { focusFirst } from "../focus/lost-focus";
  import { keepFocus } from "../focus/keep-focus";
  import IconButton from "./IconButton.svelte";
  import { NOTICE_WITH_BUTTON } from "./LiveRegion.svelte";

  // 閉じるまで出しておく知らせの中身(なくなったもの等、見落とすと困ること)。画面の下に重ねて出す(重ねる囲みは Notices.svelte)。
  // covered: 知らせがサイドバーの裏に隠れているか(その間は、「閉じる」も文言も Tab で選べなくする。Notices.svelte)
  let { covered, onclose, children }: { covered: boolean; onclose: () => void; children: Snippet } =
    $props();

  let notice: HTMLElement;

  // 知らせの中(キーで押した「閉じる」・動かしていた文言)を選んでいたら、消える前に見出しを選ぶ。
  // マウス・指で押したときは、選んでいる所(ほかのメモの本文等)から離れない(keepFocus)
  function close() {
    if (notice.contains(document.activeElement)) focusFirst();
    onclose();
  }

  // 選んでいた文言が収まって、動かせなくなると(窓を広げた・端末の向きを変えた等)、ブラウザが選択を外す。
  // 選択がページに落ちたままにならないよう、見出しを選ぶ。ほかの所を選んだとき・窓から離れただけのときは、何もしない
  function keepFocusWhenFits({ relatedTarget, currentTarget }: FocusEvent) {
    const { scrollHeight, clientHeight } = currentTarget as HTMLElement;
    if (relatedTarget === null && scrollHeight <= clientHeight) focusFirst();
  }
</script>

<!-- 文言は、知らせが上の列の下に収まる高さまでにし、超えたら中を動かして読む(文字が大きいとき・低い窓で、初めの文が上の列の裏に隠れて読めないため)。
     動かすのは文言だけにし、「閉じる」はいつも見せておく(隠れると、閉じられないように見えるため)。
     8.5rem は、積んだ知らせの上に残す所(3。Notices.svelte)・知らせの下の空き(1)・枠の余白(1.5)・下に回った「閉じる」の行(2.75)と、端数。
     上の列の下に残る高さは、AppShell.svelte が渡す(列は、文字が大きいと2行になる)。渡されなければ、1行分の列(3.5)の下とみなす。
     横向きのスマホ等の低い窓でも、3行は見せる。それで収まらない分は、積んだ知らせごとスクロールする(Notices.svelte)。
     動かせるときは、文言も Tab で選べ、上下の矢印で動かせる(ブラウザの決まり。Safari では確かめていない) -->
<div class={NOTICE_WITH_BUTTON} bind:this={notice}>
  <!-- 0 以上にはしない(covered でなければ付けず、動かせるときだけ選べる) -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <span
    class="max-h-[max(3lh,calc(var(--below-header,calc(100dvh_-_3.5rem))_-_8.5rem))] overflow-y-auto outline-offset-2 outline-base-content wrap-anywhere focus-visible:outline-2"
    tabindex={covered ? -1 : undefined}
    onblur={keepFocusWhenFits}
  >
    {@render children()}
  </span>
  <IconButton
    icon={XIcon}
    label="閉じる"
    size="md"
    class="-my-1 -mr-1"
    tabindex={covered ? -1 : undefined}
    onpointerdown={keepFocus}
    onclick={close}
  />
</div>
