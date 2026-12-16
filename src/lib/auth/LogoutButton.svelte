<script lang="ts">
  import ConfirmDialog from "../ConfirmDialog.svelte";
  import { logout } from "./logout";
  import UpdateButton from "../sync/UpdateButton.svelte";

  // 設定のメニュー(上の列の歯車)に置く、ログアウトのボタン。押したら確かめ、送れていないものが残っていれば、もう一度確かめる
  let confirmDialog: ConfirmDialog;
  let unsentDialog: ConfirmDialog;
  // 送れていないメモ・カテゴリの数(画像だけなら 0)
  let unsentCount = $state(0);
  // ログアウトの最中か(終われば画面を読み込み直す)
  let busy = $state(false);
  let error = $state("");
  // 画面が古く、ログアウトを受け付けてもらえなかったか(更新ボタンを出す)
  let outdated = $state(false);

  async function run(discardUnsent: boolean) {
    busy = true;
    error = "";
    outdated = false;
    const result = await logout({ discardUnsent });
    busy = false;
    if (result.kind === "unsent") {
      unsentCount = result.count;
      unsentDialog.open();
    } else if (result.kind === "outdated") {
      // 画面が古いことは同期の行にも出る(logout.ts)ため、ここでは押したログアウトがどうなったかを伝える
      error = "ログアウトできませんでした。更新してから、再度試してください。";
      outdated = true;
    } else if (result.kind === "failed") {
      error = "ログアウトできませんでした。通信の状態を確認し、再度試してください。";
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
<!-- 画面が古いときは、文言の終わりに続けて更新ボタンを置く -->
{#if error}
  <p class="text-xs text-error" role="alert">
    {error}{#if outdated}<UpdateButton />{/if}
  </p>
{/if}

<ConfirmDialog
  bind:this={confirmDialog}
  message="ログアウトします。この端末に保存したメモは削除されます（サーバーには残ります）。"
  confirmLabel="ログアウト"
  onconfirm={() => void run(false)}
/>

<!-- 送れていないものは、サーバーにもないため、消すと戻せない -->
<ConfirmDialog
  bind:this={unsentDialog}
  message={unsentCount > 0
    ? `未送信のメモが${unsentCount}件あります。ログアウトすると削除され、元に戻せません。`
    : "未送信の画像があります。ログアウトすると削除され、元に戻せません。"}
  confirmLabel="削除してログアウト"
  onconfirm={() => void run(true)}
/>
