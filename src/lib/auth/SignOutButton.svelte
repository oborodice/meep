<script lang="ts">
  import ConfirmDialog from "../ConfirmDialog.svelte";
  import { signOut } from "./sign-out";
  import UpdateButton from "../sync/UpdateButton.svelte";

  // 設定のメニュー(上の列の歯車)に置く、サインアウトのボタン。押したら確かめ、送れていないものが残っていれば、もう一度確かめる
  let confirmDialog: ConfirmDialog;
  let unsentDialog: ConfirmDialog;
  // 送れていないメモ・カテゴリの数(画像だけなら 0)
  let unsentCount = $state(0);
  // サインアウトの最中か(終われば画面を読み込み直す)
  let busy = $state(false);
  let error = $state("");
  // 画面が古く、サインアウトを受け付けてもらえなかったか(更新ボタンを出す)
  let outdated = $state(false);

  async function run(discardUnsent: boolean) {
    busy = true;
    error = "";
    outdated = false;
    const result = await signOut({ discardUnsent });
    busy = false;
    if (result.kind === "unsent") {
      unsentCount = result.count;
      unsentDialog.open();
    } else if (result.kind === "outdated") {
      // 画面が古いことは同期の知らせにも出る(sign-out.ts)ため、ここでは押したサインアウトがどうなったかを伝える
      error = "サインアウトできませんでした。更新してから、再度試してください。";
      outdated = true;
    } else if (result.kind === "failed") {
      error = "サインアウトできませんでした。通信の状態を確認し、再度試してください。";
    }
  }
</script>

<!-- 文字の左端を、メニューのほかの行(「テーマ」)にそろえる。ボタンの内側の余白の分だけ左右へ広げる。
     サインアウトの最中は押せなくする(disabled にはしない。app.css の .btn[aria-disabled="true"]) -->
<button
  type="button"
  class="btn btn-ghost btn-sm -mx-2 w-[calc(100%+1rem)] justify-start px-2 font-normal"
  aria-disabled={busy}
  onclick={() => {
    if (!busy) confirmDialog.open();
  }}
>
  サインアウト
</button>
<!-- 画面が古いときは、文言の終わりに続けて更新ボタンを置く -->
{#if error}
  <p class="text-sm text-error" role="alert">
    {error}{#if outdated}<UpdateButton />{/if}
  </p>
{/if}

<ConfirmDialog
  bind:this={confirmDialog}
  message="サインアウトします。この端末に保存したメモは削除されます（サーバには残ります）。"
  confirmLabel="サインアウト"
  onconfirm={() => void run(false)}
/>

<!-- 送れていないものは、サーバにもないため、消すと戻せない -->
<ConfirmDialog
  bind:this={unsentDialog}
  message={unsentCount > 0
    ? `未送信のメモが${unsentCount}件あります。サインアウトすると削除され、元に戻せません。`
    : "未送信の画像があります。サインアウトすると削除され、元に戻せません。"}
  confirmLabel="削除してサインアウト"
  onconfirm={() => void run(true)}
/>
