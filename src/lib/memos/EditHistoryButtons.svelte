<script module lang="ts">
  import { announce } from "../ui/Announcer.svelte";

  // 取り消した・やり直したことを、読み上げに伝える(EditHistory の onstep に渡す)。
  // 押したボタンにいても本文の欄にいても、本文が変わったと分からないため
  export function announceStep(step: HistoryStep): void {
    announce(step === "undo" ? "取り消しました。" : "やり直しました。");
  }
</script>

<script lang="ts">
  import RedoIcon from "@lucide/svelte/icons/redo";
  import UndoIcon from "@lucide/svelte/icons/undo";
  import type { IconDrawing } from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { keepFocus } from "../focus/keep-focus";
  import type { EditHistory, HistoryStep } from "./edit-history.svelte";

  // 本文の「取り消し」「やり直し」のボタン(曲がった矢印)。書く欄とカードで、「画像を添付」の右に置く。
  // 戻せるものがなければ、押せない見た目にし、押しても何もしない(IconButton の inactive)
  let { history }: { history: EditHistory } = $props();
</script>

<!-- 続けて打てるように、押しても入力欄を選んだままにする -->
{#snippet button(label: string, enabled: boolean, onclick: () => void, icon: IconDrawing)}
  <IconButton {icon} {label} size="md" inactive={!enabled} onpointerdown={keepFocus} {onclick} />
{/snippet}

<!-- 取り消しは左へ、やり直しは右へ曲がる矢印 -->
{@render button("取り消し", history.canUndo, () => history.undo(), UndoIcon)}
{@render button("やり直し", history.canRedo, () => history.redo(), RedoIcon)}
