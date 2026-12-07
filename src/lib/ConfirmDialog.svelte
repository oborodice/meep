<script lang="ts">
  // 取り消せない・大きな操作の前に出す確かめの画面。open() で開く。
  // message: 確かめる文言(画面の名前として読み上げる)。confirmLabel: 進めるボタンの名前。onconfirm: 進めたときの処理
  let {
    message,
    confirmLabel,
    onconfirm,
  }: { message: string; confirmLabel: string; onconfirm: () => void } = $props();

  let dialog: HTMLDialogElement;
  const titleId = $props.id();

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
  <form method="dialog" class="modal-backdrop">
    <button tabindex="-1">閉じる</button>
  </form>
</dialog>
