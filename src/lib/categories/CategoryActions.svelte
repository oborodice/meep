<script lang="ts">
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import TrashIcon from "@lucide/svelte/icons/trash";
  import type { Category } from "#shared/category";
  import { inCategory } from "#shared/memo";
  import type { IconDrawing } from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import ConfirmDialog from "../ui/ConfirmDialog.svelte";
  import { formatNumber } from "../locale";
  import { memos } from "../memos/memos.svelte";
  import { route } from "../nav/route.svelte";
  import { ALL, categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";
  import { announce } from "../ui/Announcer.svelte";

  // サイドバーのカテゴリの行の右端に置く、名前の変更と削除のボタン。
  // 名前の変更は、行がその場で入力欄に変わる(onrename で行に頼む)。削除は、中のメモがゴミ箱に移る大きな操作のため、確かめの画面で行う
  // 押したボタンは行ごと消えるため、次に選ぶ行は、サイドバー(Sidebar.svelte)が消えたのを見て決める
  // (ほかで消されたのと見分けられるよう、ここで消す前に onremove で知らせる)
  let {
    category,
    onrename,
    onremove,
  }: { category: Category; onrename: () => void; onremove: () => void } = $props();

  let removeDialog: ConfirmDialog;
  // 中のメモがどうなるか。
  // サーバのメモを一度も受け取り終えていない間(新しい端末)は、まだ届いていないメモもサーバでゴミ箱に移るため、数も、ないことも伝えない。
  // 数えるのは、確かめの画面を開くときだけ(行ごとにあり、メモが変わるたびに全ての行で数えないように)
  const contents = $derived.by(() => {
    if (!memos.loaded || !memos.received) return "中のメモはゴミ箱に移動します。";
    const count = inCategory(memos.list, category.id, categories.ids).length;
    return count > 0
      ? `中のメモ${formatNumber(count)}件はゴミ箱に移動します。`
      : "中のメモはありません。";
  });

  // 開いているカテゴリを消したら、全てのメモに移る(履歴には積まず、戻るで消したカテゴリに戻らないように)。
  // ほかのカテゴリを消したときは、今の画面のまま
  function remove() {
    const viewing = route.is(categoryRoute(category.id));
    onremove();
    categories.remove(category.id);
    if (viewing) route.replace(ALL);
    // 選び直す隣の行・見出しだけでは、消えたか読み上げでは分からないため
    announce("カテゴリを削除しました。");
  }
</script>

<!-- 色は行の文字色に合わせる。マウスを乗せた・選んだときの背景も、決まった灰色ではなく行の文字色を薄く重ねる
     (今の画面の行は青く塗っていて、決まった灰色を重ねると、そこだけ浮いて見えるため)。
     背景は、ボタン(押せる広さ。行と同じ高さ)ではなく、アイコンの周りの一回り小さい枠(24px 四方)に塗る。ボタンに塗ると、行の上下の端まで届き、
     行からはみ出しそうに見えたため。
     幅は 48px までにする。文字を大きくしたときに、文字に合わせて広がると、狭い画面で、名前とリンクの真ん中を覆うため(高さは行に合わせて広がる)。
     48px は、文字を2倍にしたときの、アイコンの周りの枠の幅(ボタンの線の分の 2px だけ、枠が縮む)。
     forced-color-adjust-auto: 絵(svg)に塗った背景は、そのままではハイコントラストの表示でも残るため、ほかのボタンと同じく出さない -->
{#snippet iconButton(label: string, title: string, onclick: () => void, icon: IconDrawing)}
  <IconButton
    {icon}
    {label}
    {title}
    size="sm"
    class="group/icon max-w-[48px] text-current hover:bg-transparent"
    iconClass="box-content forced-color-adjust-auto rounded-field p-1 group-hover/icon:bg-current/15 group-focus-visible/icon:bg-current/15"
    {onclick}
  />
{/snippet}

<!-- 読み上げの名前にカテゴリの名前を入れる(行ごとにあるため。また、メモのカードの削除(×)と同じ名前にならないように) -->
<div class="flex">
  {@render iconButton(`「${category.name}」の名前を変更`, "名前を変更", onrename, PencilIcon)}
  {@render iconButton(`「${category.name}」を削除`, "削除", () => removeDialog.open(), TrashIcon)}
</div>

<!-- 削除。中のメモはゴミ箱に移ることと、カテゴリは元に戻せないこと(メモを復元しても未分類になる)を伝え、確かめてから消す -->
<ConfirmDialog
  bind:this={removeDialog}
  message={`「${category.name}」を削除します。${contents}カテゴリは元に戻せません。`}
  confirmLabel="削除"
  onconfirm={remove}
/>
