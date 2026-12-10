<script lang="ts">
  import type { Snippet } from "svelte";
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

  // 長い本文は、すべてのメモのカードと同じ行数で止めて折りたたむ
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

<!-- 左に曲がって戻る矢印 -->
{#snippet restoreIcon()}
  <path d="M9 14 4 9l5-5" />
  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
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
     見た目をすべてのメモのカードと揃え、折りたたみの仕組みも同じものを使うため、読むだけの入力欄で出す
     (本文を選んで写すこともできる)。枠の線の濃さは、すべてのメモのカードと同じ(選んでいる間は濃くする) -->
<article
  class="card bg-base-100 border border-base-content/20 focus-within:border-base-content/60"
  bind:this={article}
>
  <div class="card-body gap-2 p-4">
    <textarea
      class={["textarea textarea-ghost min-h-0 w-full", collapsible.collapsed && "mask-b-from-70%"]}
      style:max-height={collapsible.collapsed ? `${collapsible.height}px` : null}
      rows="1"
      aria-label="メモ"
      readonly
      value={memo.body}
      {@attach autosize}
      {@attach collapsible.attach}></textarea>
    <CardThumbnails images={memo.images} />
    <div class="flex items-center gap-1">
      <CollapseToggle {collapsible} card={() => article} />
      <!-- ボタンは本文の下の右に、アイコンで並べる(すべてのメモのカードの「×」・画像のボタンと同じく、場所を取らないように)。
           何をするかは、マウスを重ねたとき(title)と読み上げで、名前(上の列のボタンと同じく名詞の形)で伝える。
           完全削除は赤にする(取り消せないため) -->
      <div class="ml-auto flex items-center gap-1">
        {#if syncStatus.isWaiting(memo.id)}
          <WaitingMark />
        {/if}
        {@render iconButton("復元", "", () => memos.restore(memo.id), restoreIcon)}
        {@render iconButton("完全削除", "text-error", ondelete, deleteForeverIcon)}
      </div>
    </div>
  </div>
</article>
