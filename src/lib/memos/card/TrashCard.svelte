<script lang="ts" module>
  import { ROUTE_NAMES } from "../../nav/routes";
  import { announce } from "../../ui/Announcer.svelte";

  // 戻したカードが、見ている画面に出ないときに、どのメモ(name)をどこへ戻したかを伝える(ゴミ箱の「復元」と、取り消しの「元に戻す」)。
  // 画面にも出すのは、カードが消えるだけでは、間違えて押したことも、行き先も、見て分からないため(ゴミ箱に入れた知らせと同じ形。
  // UndoTrash.svelte)。カテゴリのメモも、全てのメモに並ぶ
  export function announceRestored(name: string): void {
    announce(`${name}を「${ROUTE_NAMES.all}」に戻しました。`, { onScreen: true });
  }
</script>

<script lang="ts">
  import ArchiveArrowUpIcon from "@lucide/svelte/icons/archive-arrow-up";
  import TrashIcon from "@lucide/svelte/icons/trash";
  import IconButton from "../../ui/IconButton.svelte";
  import ConfirmDialog from "../../ui/ConfirmDialog.svelte";
  import CardThumbnails from "./CardThumbnails.svelte";
  import CardBody, { CARD_BODY, CARD_FRAME } from "./CardBody.svelte";
  import { LONG_MEMO_NAME_LENGTH, memoName } from "./memo-name";
  import type { Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";

  let { memo }: { memo: Memo } = $props();
  // どのメモかを伝える名前(ボタンの読み上げの名前と、復元の知らせに入れる。吹き出しには、見て分かるため入れない)
  const name = $derived(memoName(memo));
  let article: HTMLElement;
  let deleteDialog: ConfirmDialog;

  // 完全に削除すると、どうなるか。画像は、サーバからはすぐに消えないため、いつ消えるかも伝える。約1週間は、どのメモにも
  // 付いていない画像を定期処理が残しておく日数(worker/image-cleanup.ts)。残っている間も、アプリからは戻せない
  const consequence = $derived(
    memo.images.length > 0
      ? `添付した画像${memo.images.length}枚も復元できません。画像は約1週間後に消えます。`
      : "復元できません。",
  );

  // 復元・完全に削除すると、カードは押したボタンごとゴミ箱から消え、ゴミ箱の一覧が隣のカードを選ぶ(TrashList.svelte)。
  // 選び直す隣のカードだけでは、何が起きたか読み上げでは分からないため、した操作を伝える
  function restore() {
    // 一覧から消える前に取っておく
    const restored = name;
    memos.restore(memo.id);
    announceRestored(restored);
  }
  function deleteForever() {
    memos.deleteForever(memo.id);
    announce("完全に削除しました。");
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
         指で触る端末(スマホ)では、ボタンが大きいため、選んだカードの下の列のボタンと同じく、間を空けずに並べる -->
    <div class="flex items-start gap-2">
      <CardBody body={memo.body} {name} card={() => article} readonly />
      <div class="flex pointer-fine:gap-1">
        <!-- 箱から上へ出る矢印(しまった所から出すと分かるように。
             曲がって戻る矢印は、本文の「取り消し」と見分けにくいため使わない) -->
        <IconButton
          icon={ArchiveArrowUpIcon}
          label="{name}を復元"
          title="復元"
          size="sm"
          data-press-series="restore-memo"
          onclick={restore}
        />
        <!-- ゴミ箱の形(メモをゴミ箱に入れるボタンは「×」のため、入れるのではなく消すボタンだと見分けられる) -->
        <IconButton
          icon={TrashIcon}
          label="{name}を完全削除"
          title="完全削除"
          size="sm"
          class="text-error"
          onclick={() => deleteDialog.open()}
        />
      </div>
    </div>
    <CardThumbnails memoId={memo.id} images={memo.images} {name} />
  </div>
</article>

<!-- 完全に削除は取り消せないため、確かめてから消す(カテゴリの削除と同じく、消すものごとに持つ) -->
<ConfirmDialog
  bind:this={deleteDialog}
  message={`${memoName(memo, LONG_MEMO_NAME_LENGTH)}を完全に削除します。${consequence}`}
  confirmLabel="完全に削除"
  onconfirm={deleteForever}
/>
