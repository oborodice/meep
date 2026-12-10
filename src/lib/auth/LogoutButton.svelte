<script lang="ts">
  import ConfirmDialog from "../ConfirmDialog.svelte";
  import { OUTDATED_MESSAGE } from "../sync/outdated";
  import { logout } from "./logout";

  // 設定のメニュー(上の列の歯車)に置く、ログアウトのボタン。押したら確かめ、送れていないものが残っていれば、もう一度確かめる
  let confirmDialog: ConfirmDialog;
  let unsentDialog: ConfirmDialog;
  // 送れていないメモ・カテゴリの数(画像だけなら 0)
  let unsentCount = $state(0);
  // ログアウトの最中か(終われば画面を読み込み直す)
  let busy = $state(false);
  let error = $state("");

  async function run(discardUnsent: boolean) {
    busy = true;
    error = "";
    const result = await logout({ discardUnsent });
    busy = false;
    if (result.kind === "unsent") {
      unsentCount = result.count;
      unsentDialog.open();
    } else if (result.kind === "outdated") {
      error = OUTDATED_MESSAGE;
    } else if (result.kind === "failed") {
      error = "ログアウトできませんでした。通信を確かめて、もう一度試してください";
    }
  }
</script>

<!-- 文字の左端を、メニューのほかの行(「テーマ」)にそろえる。ボタンの内側の余白の分だけ左右へ広げる -->
<button
  type="button"
  class="btn btn-ghost btn-sm -mx-2 w-[calc(100%+1rem)] justify-start px-2 font-normal"
  disabled={busy}
  onclick={() => confirmDialog.open()}
>
  ログアウト
</button>
{#if error}
  <p class="text-xs text-error" role="alert">{error}</p>
{/if}

<ConfirmDialog
  bind:this={confirmDialog}
  message="ログアウトします。この端末に保存したメモは消えます(サーバーには残ります)"
  confirmLabel="ログアウト"
  onconfirm={() => void run(false)}
/>

<!-- 送れていないものは、サーバーにもないため、消すと戻せない -->
<ConfirmDialog
  bind:this={unsentDialog}
  message={unsentCount > 0
    ? `送れていないメモが${unsentCount}件あります。ログアウトすると消え、元に戻せません`
    : "送れていない画像があります。ログアウトすると消え、元に戻せません"}
  confirmLabel="消してログアウト"
  onconfirm={() => void run(true)}
/>
