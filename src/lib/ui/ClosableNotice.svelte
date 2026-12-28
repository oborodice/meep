<script lang="ts">
  import XIcon from "@lucide/svelte/icons/x";
  import type { Snippet } from "svelte";
  import { focusFirst } from "../focus/lost-focus";
  import { keepFocus } from "../focus/keep-focus";
  import IconButton from "./IconButton.svelte";
  import { NOTICE_WITH_BUTTON } from "./LiveRegion.svelte";

  // 閉じるまで出しておく知らせの中身(なくなったもの等、見落とすと困ること)。画面の下に重ねて出す(重ねる囲みは Notices.svelte)。
  // covered: 「閉じる」がサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)
  let { covered, onclose, children }: { covered: boolean; onclose: () => void; children: Snippet } =
    $props();

  // キーで押したら、ボタンが消える前に見出しを選ぶ。
  // マウス・指で押したときは、選んでいる所(ほかのメモの本文等)から離れない(keepFocus)
  function close(e: MouseEvent) {
    if (document.activeElement === e.currentTarget) focusFirst();
    onclose();
  }
</script>

<div class={NOTICE_WITH_BUTTON}>
  <span class="wrap-anywhere">{@render children()}</span>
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
