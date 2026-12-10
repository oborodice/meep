<script lang="ts">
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

<!-- ゴミ箱の中のメモのカード。本文は読むだけ(直すときは、戻してから直す)。
     見た目をすべてのメモのカードと揃え、折りたたみの仕組みも同じものを使うため、読むだけの入力欄で出す
     (本文を選んで写すこともできる)。選んでいる間は、すべてのメモのカードと同じく、枠の線を濃くする -->
<article
  class="card bg-base-100 border border-base-300 focus-within:border-base-content/40"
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
      <!-- ボタンは本文の下の右に、文字で並べる(何が起きるかが分かり、スマホでも押しやすいように) -->
      <div class="ml-auto flex items-center gap-1">
        {#if syncStatus.isWaiting(memo.id)}
          <WaitingMark />
        {/if}
        <button class="btn btn-ghost btn-sm" type="button" onclick={() => memos.restore(memo.id)}>
          戻す
        </button>
        <button class="btn btn-ghost btn-sm text-error" type="button" onclick={ondelete}>
          完全に削除
        </button>
      </div>
    </div>
  </div>
</article>
