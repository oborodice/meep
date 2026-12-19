<script lang="ts">
  import { syncStatus } from "./sync/sync-status.svelte";

  // 取り消せない・大きな操作の前に出す確かめの画面。open() で開く。
  // message: 確かめる文言(画面の名前として読み上げる)。confirmLabel: 進めるボタンの名前。onconfirm: 進めたときの処理
  let {
    message,
    confirmLabel,
    onconfirm,
  }: { message: string; confirmLabel: string; onconfirm: () => void } = $props();

  let dialog: HTMLDialogElement;
  const titleId = $props.id();

  // 画面が古くなったら閉じる。開いた所(ゴミ箱のカード・サイドバーのカテゴリ)ごと止まり(inert)、押せないまま、
  // 後ろの更新ボタンも覆うため。止める前に閉じ、開いたボタンに選択を戻して、止めた所を選んでいたときと同じく選び直させる
  // (SyncStatus.svelte・AppShell.svelte)。サインアウトの確かめも閉じるが、止めない所のため、また開ける
  $effect.pre(() => {
    // 描く前(bind:this の前)にも動くため、まだないことがある
    if (syncStatus.outdated) dialog?.close();
  });

  export function open(): void {
    dialog.showModal();
  }

  function confirm() {
    onconfirm();
    dialog.close();
  }
</script>

<!-- 開いたときは「キャンセル」を選んだ状態にする(うっかり進めないように)。Esc・外側を押したときも、キャンセルと同じく閉じる -->
<dialog class="modal" aria-labelledby={titleId} bind:this={dialog}>
  <div class="modal-box">
    <p id={titleId} class="wrap-break-word">{message}</p>
    <div class="modal-action">
      <form method="dialog">
        <button class="btn">キャンセル</button>
      </form>
      <button class="btn btn-error" type="button" onclick={confirm}>{confirmLabel}</button>
    </div>
  </div>
  <!-- 外側を押して閉じるための所(daisyUI)。Tab では止まらないが、読み上げで見て回ると出てくるため、読み上げにも出さない
       (閉じるのは Esc・キャンセルでできる) -->
  <form method="dialog" class="modal-backdrop" aria-hidden="true">
    <button tabindex="-1">閉じる</button>
  </form>
</dialog>
