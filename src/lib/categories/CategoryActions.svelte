<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Category } from "#shared/category";
  import { inCategory } from "#shared/memo";
  import Icon, { TRASH_BIN } from "../ui/Icon.svelte";
  import ConfirmDialog from "../ui/ConfirmDialog.svelte";
  import { memos } from "../memos/memos.svelte";
  import { route } from "../nav/route.svelte";
  import { ALL, categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";
  import { tooltip } from "../ui/tooltip";
  import { announce } from "../ui/Announcer.svelte";

  // サイドバーのカテゴリの行の右端に置く、名前の変更と削除のボタン。
  // 名前の変更は、行がその場で入力欄に変わる(onrename で行に頼む)。削除は、中のメモがゴミ箱に移る大きな操作のため、確かめの画面で行う
  // onremove: 消す直前に呼ぶ(押したボタンは行ごと消えるため、行の側で次に選ぶ場所を決める)
  let {
    category,
    onrename,
    onremove,
  }: { category: Category; onrename: () => void; onremove: () => void } = $props();

  let removeDialog: ConfirmDialog;
  // 消すと、ゴミ箱に移るメモの数(確かめの画面を開いたときに数える)
  let count = $state(0);

  function askRemove() {
    count = inCategory(memos.list, category.id, categories.ids).length;
    removeDialog.open();
  }

  // 開いているカテゴリを消したら、全てのメモに移る(履歴には積まず、戻るで消したカテゴリに戻らないように)。
  // ほかのカテゴリを消したときは、今の画面のまま
  function remove() {
    onremove();
    const viewing = route.is(categoryRoute(category.id));
    categories.remove(category.id);
    if (viewing) route.replace(ALL);
    // 選び直す隣の行・見出しだけでは、消えたか読み上げでは分からないため
    announce("カテゴリを削除しました。");
  }
</script>

<!-- アイコンだけのボタン。label: 読み上げの名前。title: 吹き出し(マウスを乗せた・キーボードで選んだとき)の名前。icon: アイコンの線。
     色は行の文字色に合わせる。マウスを乗せた・選んだときの背景も、決まった灰色ではなく行の文字色を薄く重ねる
     (今の画面の行は青く塗っていて、決まった灰色を重ねると、そこだけ浮いて見えるため)。
     背景は、ボタン(押せる広さ。行と同じ高さ)ではなく、内側の一回り小さい枠に塗る。ボタンに塗ると、行の上下の端まで届き、
     行からはみ出しそうに見えたため -->
{#snippet iconButton(label: string, title: string, onclick: () => void, icon: Snippet)}
  <button
    type="button"
    class="group/icon btn btn-square btn-ghost btn-sm text-current hover:bg-transparent"
    aria-label={label}
    {@attach tooltip(title)}
    {onclick}
  >
    <span
      class="grid size-6 place-items-center rounded-field group-hover/icon:bg-current/15 group-focus-visible/icon:bg-current/15"
    >
      <Icon size="sm">
        {@render icon()}
      </Icon>
    </span>
  </button>
{/snippet}

{#snippet pencil()}
  <path d="M12 20h9" />
  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
{/snippet}

{#snippet trash()}
  <path d={TRASH_BIN} />
{/snippet}

<!-- 読み上げの名前にカテゴリの名前を入れる(行ごとにあるため。また、メモのカードの削除(×)と同じ名前にならないように) -->
<div class="flex">
  {@render iconButton(`「${category.name}」の名前を変更`, "名前を変更", onrename, pencil)}
  {@render iconButton(`「${category.name}」を削除`, "削除", askRemove, trash)}
</div>

<!-- 削除。中のメモはゴミ箱に移ることを伝え、確かめてから消す -->
<ConfirmDialog
  bind:this={removeDialog}
  message={`「${category.name}」を削除します。${count > 0 ? `中のメモ${count}件はゴミ箱に移動します。` : "中のメモはありません。"}`}
  confirmLabel="削除"
  onconfirm={remove}
/>
