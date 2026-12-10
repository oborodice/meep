<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Category } from "#shared/category";
  import { inCategory } from "#shared/memo";
  import ConfirmDialog from "../ConfirmDialog.svelte";
  import { memos } from "../memos/memos.svelte";
  import { route } from "../nav/route.svelte";
  import { ALL, categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";

  // サイドバーのカテゴリの行の右端に置く、名前の変更と削除のボタン。
  // 名前の変更は、行がその場で入力欄に変わる(onrename で行に頼む)。削除は、中のメモがゴミ箱に移る大きな操作のため、確かめの画面で行う
  let { category, onrename }: { category: Category; onrename: () => void } = $props();

  let removeDialog: ConfirmDialog;
  // 消すと、ゴミ箱に移るメモの数(確かめの画面を開いたときに数える)
  let count = $state(0);

  function askRemove() {
    count = inCategory(memos.list, category.id, categories.ids).length;
    removeDialog.open();
  }

  // 開いているカテゴリを消したら、すべてのメモに移る(履歴には積まず、戻るで消したカテゴリに戻らないように)。
  // ほかのカテゴリを消したときは、今の画面のまま
  function remove() {
    const viewing = route.is(categoryRoute(category.id));
    categories.remove(category.id);
    if (viewing) route.replace(ALL);
  }
</script>

<!-- アイコンだけのボタン。label: 読み上げの名前。title: マウスを乗せたときに出す名前。icon: アイコンの線。
     色は行の文字色に合わせる(今の画面の行は背景が濃く、文字が白いため)。マウスを乗せた・選んだときの背景も、
     決まった灰色ではなく行の文字色を薄く重ねる(濃い行の上で灰色が浮き、白いアイコンが見えなくならないように) -->
{#snippet iconButton(label: string, title: string, onclick: () => void, icon: Snippet)}
  <button
    type="button"
    class="btn btn-square btn-ghost btn-sm text-current hover:border-transparent hover:bg-current/15 focus-visible:bg-current/15"
    aria-label={label}
    {title}
    {onclick}
  >
    <svg
      class="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {@render icon()}
    </svg>
  </button>
{/snippet}

{#snippet pencil()}
  <path d="M12 20h9" />
  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
{/snippet}

{#snippet trash()}
  <path d="M3 6h18" />
  <path d="M8 6V4h8v2" />
  <path d="M19 6l-1 14H6L5 6" />
{/snippet}

<!-- 読み上げの名前にカテゴリの名前を入れる(行ごとにあるため。また、メモのカードの削除(×)と同じ名前にならないように) -->
<div class="flex">
  {@render iconButton(`「${category.name}」の名前を変更`, "名前を変更", onrename, pencil)}
  {@render iconButton(`「${category.name}」を削除`, "削除", askRemove, trash)}
</div>

<!-- 削除。中のメモはゴミ箱に移ることを伝え、確かめてから消す -->
<ConfirmDialog
  bind:this={removeDialog}
  message={`「${category.name}」を削除します。${count > 0 ? `中のメモ${count}件はゴミ箱に移ります` : "中のメモはありません"}`}
  confirmLabel="削除"
  onconfirm={remove}
/>
