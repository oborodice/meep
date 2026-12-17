<script lang="ts">
  import { TRASH_BIN } from "../../Icon.svelte";
  import IconButton from "../../IconButton.svelte";
  import CardThumbnails from "./CardThumbnails.svelte";
  import CardBody from "./CardBody.svelte";
  import type { Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";

  // ondelete: 「完全に削除」を押したとき。確かめてから消すため、消すのは呼んだ側(TrashList)が行う
  let { memo, ondelete }: { memo: Memo; ondelete: () => void } = $props();
  let article: HTMLElement;
</script>

<!-- ゴミ箱の中のメモのカード。本文は読むだけ(直すときは、戻してから直す)。
     見た目と折りたたみを全てのメモのカードと揃えるため、同じ本文の欄(CardBody)を、読むだけで出す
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
         名前は、上の列のボタンと同じく名詞の形にする。完全削除は赤にする(取り消せないため) -->
    <div class="flex items-start gap-2">
      <CardBody body={memo.body} card={() => article} readonly />
      <div class="flex gap-1">
        <!-- ゴミ箱から上へ出る矢印(隣の「完全削除」と同じゴミ箱の形で、ゴミ箱から出すと分かるように。
             曲がって戻る矢印は、本文の「取り消し」と見分けにくいため使わない) -->
        <IconButton label="復元" size="sm" onclick={() => memos.restore(memo.id)}>
          <path d={TRASH_BIN} />
          <path d="M12 17v-6" />
          <path d="m9.5 13.5 2.5-2.5 2.5 2.5" />
        </IconButton>
        <!-- ×の入ったゴミ箱(Keep・Gmail の「完全に削除」と同じ形。ゴミ箱の中で、ゴミ箱に入れるのではなく、ゴミ箱からも消すと分かるように) -->
        <IconButton label="完全削除" size="sm" class="text-error" onclick={ondelete}>
          <path d={TRASH_BIN} />
          <path d="m10 11 4 4" />
          <path d="m14 11-4 4" />
        </IconButton>
      </div>
    </div>
    <CardThumbnails images={memo.images} />
  </div>
</article>
