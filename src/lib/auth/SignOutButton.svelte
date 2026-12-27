<script lang="ts">
  import ConfirmDialog from "../ui/ConfirmDialog.svelte";
  import { keepUnsent, signOut, type SignOutResult, type Unsent } from "./sign-out";
  import UpdateButton from "../sync/UpdateButton.svelte";
  import { RETRY_MESSAGE } from "../sync/outdated";
  import ErrorLine from "../ui/ErrorLine.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";
  import BusyLabel from "../ui/BusyLabel.svelte";

  // 設定のメニュー(上の列の歯車)に置く、サインアウトのボタン。押したら確かめ、送れていないもの・書きかけが残っていれば、もう一度確かめる
  let confirmDialog: ConfirmDialog;
  let unsentDialog: ConfirmDialog;
  // 確かめている、送れていないもの・書きかけ
  let unsent = $state<Unsent>();
  // サインアウトの最中か(終われば画面を読み込み直す)
  let busy = $state(false);
  type Failure = Extract<SignOutResult, { kind: "outdated" | "failed" | "signedInElsewhere" }>;

  // 前に押したときの失敗(なければ null)。押し直したら消す
  let failure = $state<Failure | null>(null);

  let button: HTMLButtonElement;
  // 待つ間に設定のメニュー(popover)が閉じられていたら(Esc・外を押す・Tab で外へ移る)、開き直す。
  // 閉じたメニューの中では、確かめの画面も知らせも見えない(確かめの画面は、見えないまま後ろを操作できなくする)ため。
  // 選択がページの頭・メニューの中・歯車にあれば、このボタンも選ぶ(知らせのそばに選択を置き、Tab で外へ移ればまた閉じるように)。
  // ほかへ移って使っていたら(カードに書いている等)、選択は奪わない(知らせは読み上げで伝わる。メニューは、次に選択が外へ移ったら閉じる)
  function reopenMenu() {
    const menu = button.closest<HTMLElement>("[popover]");
    if (!menu || menu.matches(":popover-open")) return;
    const active = document.activeElement;
    const nearMenu =
      active === document.body ||
      menu.contains(active) ||
      (active instanceof HTMLButtonElement && active.popoverTargetElement === menu);
    menu.showPopover();
    if (nearMenu) button.focus();
  }

  // confirmed は、消してよいと確かめた、送れていないもの・書きかけ(確かめる前は省く)
  async function run(confirmed?: Unsent) {
    busy = true;
    failure = null;
    const result = await signOut({ confirmed });
    busy = false;
    // いつもの画面は隠れていて、サインイン画面が次の操作になるため、メニューも確かめも知らせも出さない
    if (result.kind === "signInRequired") return;
    if (result.kind !== "ok") reopenMenu();
    if (result.kind === "unsent") {
      unsent = result;
      unsentDialog.open();
    } else if (result.kind !== "ok") {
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
      case "failed":
        return `サインアウトできませんでした。${RETRY_MESSAGE}`;
      case "signedInElsewhere":
        return "ほかのタブでサインインし直したため、サインアウトしませんでした。";
    }
  }
</script>

<!-- 文字の左端を、メニューのほかの行(「テーマ」)にそろえる。ボタンの内側の余白の分だけ左右へ広げる。
     指で触る端末(スマホ)では、指で押す高さにする(app.css の touch)。
     サインアウトの最中は押せなくし(disabled にはしない。app.css の、押せないボタンの決まり)、待っていることを読み上げと回る印(BusyLabel)で伝える -->
<button
  type="button"
  class="btn btn-ghost btn-sm -mx-2 w-[calc(100%+1rem)] justify-start px-2 font-normal not-pointer-fine:h-touch"
  aria-disabled={busy}
  aria-busy={busy}
  bind:this={button}
  onclick={() => {
    if (!busy) confirmDialog.open();
  }}
>
  <BusyLabel {busy} size="xs">サインアウト</BusyLabel>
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
  onconfirm={() => void run(unsent)}
  oncancel={() => {
    if (unsent?.signedOutOnServer) keepUnsent(unsent);
  }}
/>
