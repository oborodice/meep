<script lang="ts">
  import { TRASH_BIN } from "../../ui/Icon.svelte";
  import IconButton from "../../ui/IconButton.svelte";
  import ConfirmDialog from "../../ui/ConfirmDialog.svelte";
  import CardThumbnails from "./CardThumbnails.svelte";
  import CardBody, { CARD_BODY, CARD_FRAME } from "./CardBody.svelte";
  import { memoName } from "./memo-name";
  import type { Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";
  import { announce } from "../../ui/Announcer.svelte";

  let { memo }: { memo: Memo } = $props();
  // 読み上げで、どのメモかを伝える名前(ボタンの読み上げの名前に入れる。吹き出しには、見て分かるため入れない)
  const name = $derived(memoName(memo.body));
  let article: HTMLElement;
  let deleteDialog: ConfirmDialog;

  // 復元・完全に削除すると、カードは押したボタンごとゴミ箱から消え、ゴミ箱の一覧が隣のカードを選ぶ(TrashList.svelte)。
  // 選び直す隣のカードだけでは、何が起きたか読み上げでは分からないため、した操作を伝える
  function leave(action: () => void, done: string) {
    action();
    announce(done);
  }
</script>

<!-- ゴミ箱の中のメモのカード。本文は読むだけ(直すときは、戻してから直す)。
     見た目と折りたたみを全てのメモのカードと揃えるため、同じ本文の欄(CardBody)を、読むだけで出す
     (本文を選んで写すこともできる)。枠の線は、全てのメモのカードと同じ(選んでいる間は濃く太く見せる。app.css の、選んでいる間の枠)。
     メモの ID は、取り消しの「元に戻す」でゴミ箱から消えるときに、このカードを見つけるため(card-list-focus.ts)。
     重ねる順をカードの中で閉じる(全てのメモのカードと同じく、「未送信」の印が画面の下の知らせより手前に出ないように) -->
<article data-memo-id={memo.id} class={CARD_FRAME} bind:this={article}>
  <!-- 送れるのを待っているメモに付ける印(全てのメモのカードと同じく、カードの右の縁に重ねて出る) -->
  {#if syncStatus.isWaiting(memo.id)}
    <WaitingMark />
  {/if}
  <div class={CARD_BODY}>
    <!-- 復元・完全削除は、全てのメモのカードの「×」(削除)と同じく、本文の右上にアイコンで並べる
         (メモそのものへの操作を、どの画面でも右上に置くため。ボタンのための行を足さず、場所を取らないように)。
         名前は、上の列のボタンと同じく名詞の形にする。完全削除は赤にする(取り消せないため)。
         指で触る端末(スマホ)では、それぞれ 6px ずつ広げた押せる所(IconButton の sm)が重ならないよう、間を 12px 空ける -->
    <div class="flex items-start gap-2">
      <CardBody body={memo.body} card={() => article} readonly />
      <div class="flex gap-1 not-pointer-fine:gap-3">
        <!-- ゴミ箱から上へ出る矢印(隣の「完全削除」と同じゴミ箱の形で、ゴミ箱から出すと分かるように。
             曲がって戻る矢印は、本文の「取り消し」と見分けにくいため使わない) -->
        <IconButton
          label="{name}を復元"
          title="復元"
          size="sm"
          onclick={() => leave(() => memos.restore(memo.id), "ゴミ箱から戻しました。")}
        >
          <path d={TRASH_BIN} />
          <path d="M12 17v-6" />
          <path d="m9.5 13.5 2.5-2.5 2.5 2.5" />
        </IconButton>
        <!-- ×の入ったゴミ箱(Keep・Gmail の「完全に削除」と同じ形。ゴミ箱の中で、ゴミ箱に入れるのではなく、ゴミ箱からも消すと分かるように) -->
        <IconButton
          label="{name}を完全削除"
          title="完全削除"
          size="sm"
          class="text-error"
          onclick={() => deleteDialog.open()}
        >
          <path d={TRASH_BIN} />
          <path d="m10 11 4 4" />
          <path d="m14 11-4 4" />
        </IconButton>
      </div>
    </div>
    <CardThumbnails memoId={memo.id} images={memo.images} {name} />
  </div>
</article>

<!-- 完全に削除は取り消せないため、確かめてから消す(カテゴリの削除と同じく、消すものごとに持つ) -->
<ConfirmDialog
  bind:this={deleteDialog}
  message="完全に削除します。復元できません。"
  confirmLabel="完全に削除"
  onconfirm={() => leave(() => memos.deleteForever(memo.id), "完全に削除しました。")}
/>
