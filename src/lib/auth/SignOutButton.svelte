<script lang="ts">
  import { APP_NAME } from "../app-name";
  import ConfirmDialog from "../ui/ConfirmDialog.svelte";
  import { signOut, type SignOutResult, type Unsent } from "./sign-out";
  import UpdateButton from "../sync/UpdateButton.svelte";
  import { RETRY_MESSAGE } from "../sync/outdated";
  import ErrorLine from "../ui/ErrorLine.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";

  // 設定のメニュー(上の列の歯車)に置く、サインアウトのボタン。押したら確かめ、送れていないもの・書きかけが残っていれば、もう一度確かめる
  let confirmDialog: ConfirmDialog;
  let unsentDialog: ConfirmDialog;
  // 確かめている、送れていないもの・書きかけ
  let unsent = $state<Unsent>();
  type Failure = Exclude<SignOutResult, { kind: "ok" | "unsent" | "signInRequired" }>;

  // 前に押したときの失敗(なければ null)。押し直したら消す
  let failure = $state<Failure | null>(null);

  let button: HTMLButtonElement;

  // discard は、送れていないもの・書きかけを消してよいと確かめたか
  async function run(discard = false) {
    failure = null;
    const result = await signOut({ discard });
    // サインイン画面になったら、いつもの画面は隠れているため、メニューも確かめも知らせも出さない
    if (result.kind === "ok" || result.kind === "signInRequired") return;
    // 使えなくしていた画面(SigningOut.svelte)が開いたときに閉じた、設定のメニューを開き直して、押したボタンに戻す。
    // 確かめも知らせもメニューの中にあり、閉じたままでは見えないため。
    // 先に歯車を選ぶのは、メニューを Esc で閉じたときに、ブラウザが、開く前に選んでいた所に戻すため
    const menu = button.closest<HTMLElement>("[popover]");
    document.querySelector<HTMLElement>(`[popovertarget="${menu?.id}"]`)?.focus();
    menu?.showPopover();
    button.focus();
    if (result.kind === "unsent") {
      unsent = result;
      unsentDialog.open();
    } else {
      failure = result;
    }
  }

  // 消してよいかを確かめる文。残っているものを並べる(画像は数えない。メモも送れていなければ、メモだけを伝える)
  function unsentMessage({ count, images, drafts }: Unsent): string {
    const left = [];
    if (count > 0) left.push(`未送信のメモが${count}件`);
    else if (images) left.push(drafts > 0 ? "未送信の画像と" : "未送信の画像が");
    if (drafts > 0) left.push(`書きかけのメモが${drafts}件`);
    return `${left.join("、")}あります。サインアウトすると削除され、元に戻せません。`;
  }

  // 失敗ごとの文。画面が古いときは、文の終わりに更新ボタンを続ける
  function message(failure: Failure): string {
    switch (failure.kind) {
      case "outdated":
        // 画面が古いことは同期の知らせにも出る(sign-out.ts)ため、ここでは押したサインアウトがどうなったかを伝える
        return "サインアウトできませんでした。更新してから、再度試してください。";
      case "otherTab":
        return `サインアウトできませんでした。ほかのタブで開いている${APP_NAME}を閉じるか、しばらく待ってから、再度試してください。`;
      case "failed":
        return `サインアウトできませんでした。${RETRY_MESSAGE}`;
      case "signedInElsewhere":
        return "ほかのタブでサインインし直したため、サインアウトしませんでした。";
    }
  }
</script>

<!-- 文字の左端を、メニューのほかの行(「テーマ」)にそろえる。ボタンの内側の余白の分だけ左右へ広げる。
     指で触る端末(スマホ)では、指で押す高さにする(app.css の touch) -->
<button
  type="button"
  class="btn btn-ghost btn-sm -mx-2 w-[calc(100%+1rem)] justify-start px-2 font-normal not-pointer-fine:h-touch"
  bind:this={button}
  onclick={() => confirmDialog.open()}
>
  サインアウト
</button>
<LiveRegion shown={failure !== null} urgent>
  {#if failure}
    <ErrorLine>
      {message(failure)}{#if failure.kind === "outdated"}<UpdateButton />{/if}
    </ErrorLine>
  {/if}
</LiveRegion>

<ConfirmDialog
  bind:this={confirmDialog}
  message="サインアウトします。この端末に保存したメモは削除されます（サーバには残ります）。"
  confirmLabel="サインアウト"
  onconfirm={() => void run()}
/>

<!-- 送れていないものと書きかけは、サーバにもないため、消すと戻せない -->
<ConfirmDialog
  bind:this={unsentDialog}
  message={unsent ? unsentMessage(unsent) : ""}
  confirmLabel="削除してサインアウト"
  onconfirm={() => void run(true)}
/>
