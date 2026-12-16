<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../Icon.svelte";
  import { autosize } from "../../autosize";
  import CardThumbnails from "./CardThumbnails.svelte";
  import CollapseToggle from "./CollapseToggle.svelte";
  import { Collapsible } from "./collapsible.svelte";
  import type { Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";

  // ondelete: 「完全に削除」を押したとき。確かめてから消すため、消すのは呼んだ側(TrashList)が行う
  let { memo, ondelete }: { memo: Memo; ondelete: () => void } = $props();
  let article: HTMLElement;

  // 長い本文は、全てのメモのカードと同じ行数で止めて折りたたむ
  const collapsible = new Collapsible();

  // ほかの端末やタブから本文が変わったときに、高さと長さを確かめ直す
  $effect(() => {
    void memo.body;
    collapsible.measure();
  });
</script>

{#snippet iconButton(label: string, className: string, onclick: () => void, icon: Snippet)}
  <button
    class={["btn btn-ghost btn-square btn-sm", className]}
    type="button"
    aria-label={label}
    title={label}
    {onclick}
  >
    <Icon size="sm">
      {@render icon()}
    </Icon>
  </button>
{/snippet}

<!-- ゴミ箱から上へ出る矢印(隣の「完全削除」と同じゴミ箱の形で、ゴミ箱から出すと分かるように。
     曲がって戻る矢印は、本文の「取り消し」と見分けにくいため使わない) -->
{#snippet restoreIcon()}
  <path d="M3 6h18" />
  <path d="M8 6V4h8v2" />
  <path d="M19 6l-1 14H6L5 6" />
  <path d="M12 17v-6" />
  <path d="m9.5 13.5 2.5-2.5 2.5 2.5" />
{/snippet}

<!-- ×の入ったゴミ箱(Keep・Gmail の「完全に削除」と同じ形。ゴミ箱の中で、ゴミ箱に入れるのではなく、ゴミ箱からも消すと分かるように) -->
{#snippet deleteForeverIcon()}
  <path d="M3 6h18" />
  <path d="M8 6V4h8v2" />
  <path d="M19 6l-1 14H6L5 6" />
  <path d="m10 11 4 4" />
  <path d="m14 11-4 4" />
{/snippet}

<!-- ゴミ箱の中のメモのカード。本文は読むだけ(直すときは、戻してから直す)。
     見た目を全てのメモのカードと揃え、折りたたみの仕組みも同じものを使うため、読むだけの入力欄で出す
     (本文を選んで写すこともできる)。枠の線の濃さは、全てのメモのカードと同じ(選んでいる間は濃くする) -->
<article
  class="card bg-base-100 border border-line focus-within:border-line-strong"
  bind:this={article}
>
  <!-- 送れるのを待っているメモに付ける印(全てのメモのカードと同じく、カードの右の縁に重ねて出る) -->
  {#if syncStatus.isWaiting(memo.id)}
    <WaitingMark />
  {/if}
  <div class="card-body gap-2 p-4">
    <!-- 復元・完全削除は、全てのメモのカードの「×」(削除)と同じく、本文の右上にアイコンで並べる
         (メモそのものへの操作を、どの画面でも右上に置くため。ボタンのための行を足さず、場所を取らないように)。
         何をするかは、マウスを重ねたとき(title)と読み上げで、名前(上の列のボタンと同じく名詞の形)で伝える。
         完全削除は赤にする(取り消せないため) -->
    <div class="flex items-start gap-2">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <textarea
          class={[
            "textarea textarea-ghost min-h-0 w-full",
            collapsible.collapsed && "mask-b-from-70%",
          ]}
          style:max-height={collapsible.collapsed ? `${collapsible.height}px` : null}
          rows="1"
          aria-label="メモ"
          readonly
          value={memo.body}
          {@attach autosize}
          {@attach collapsible.attach}></textarea>
        <CollapseToggle {collapsible} card={() => article} class="self-start" />
      </div>
      <div class="flex gap-1">
        {@render iconButton("復元", "", () => memos.restore(memo.id), restoreIcon)}
        {@render iconButton("完全削除", "text-error", ondelete, deleteForeverIcon)}
      </div>
    </div>
    <CardThumbnails images={memo.images} />
  </div>
</article>
