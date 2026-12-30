<script lang="ts">
  import { onMount } from "svelte";

  // サインアウトの最中に、確かめの画面と同じ見た目で、画面全体に重ねて出す。モーダルの dialog で、終わるまで後ろを操作できなくする
  // (数えた後に書いたものが、一緒に消えないように)。画面の一番外側に置く(設定のメニューの中では、メニューが閉じると隠れるため)
  let dialog: HTMLDialogElement | undefined;
  const textId = $props.id();

  // 開くと dialog そのものが選ばれ(中に選べるものがないため)、名前が読み上げられる
  onMount(() => dialog?.showModal());

  // 閉じられないようにする(closedby)。効かないブラウザ(Safari 等)で Esc・「戻る」で閉じたら、開き直す。
  // サインインが要るようになって閉じたとき(App.svelte)も、サインアウトを終えている間なら開き直し、ほかは、もう置かれていない
  function reopen() {
    dialog?.showModal();
  }
</script>

<dialog class="modal" closedby="none" aria-labelledby={textId} bind:this={dialog} onclose={reopen}>
  <div class="modal-box flex w-auto items-center gap-3">
    <span class="loading loading-sm shrink-0 loading-spinner" aria-hidden="true"></span>
    <p id={textId}>サインアウトしています…</p>
  </div>
</dialog>
