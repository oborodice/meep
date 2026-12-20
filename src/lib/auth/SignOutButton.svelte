<script lang="ts">
  import ConfirmDialog from "../ui/ConfirmDialog.svelte";
  import { signOut } from "./sign-out";
  import UpdateButton from "../sync/UpdateButton.svelte";
  import { RETRY_MESSAGE } from "../sync/outdated";
  import WarningIcon from "../ui/WarningIcon.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";
  import BusyLabel from "../ui/BusyLabel.svelte";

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

  async function run(discardUnsent: boolean) {
    busy = true;
    error = "";
    outdated = false;
    const result = await signOut({ discardUnsent });
    busy = false;
    if (result.kind !== "ok") reopenMenu();
    if (result.kind === "unsent") {
      unsentCount = result.count;
      unsentDialog.open();
    } else if (result.kind === "outdated") {
      // 画面が古いことは同期の知らせにも出る(sign-out.ts)ため、ここでは押したサインアウトがどうなったかを伝える
      error = "サインアウトできませんでした。更新してから、再度試してください。";
      outdated = true;
    } else if (result.kind === "failed") {
      error = `サインアウトできませんでした。${RETRY_MESSAGE}`;
    }
  }
</script>

<!-- 文字の左端を、メニューのほかの行(「テーマ」)にそろえる。ボタンの内側の余白の分だけ左右へ広げる。
     サインアウトの最中は押せなくし(disabled にはしない。app.css の .btn[aria-disabled="true"])、待っていることを読み上げと回る印(BusyLabel)で伝える -->
<button
  type="button"
  class="btn btn-ghost btn-sm -mx-2 w-[calc(100%+1rem)] justify-start px-2 font-normal"
  aria-disabled={busy}
  aria-busy={busy}
  bind:this={button}
  onclick={() => {
    if (!busy) confirmDialog.open();
  }}
>
  <BusyLabel {busy} size="xs">サインアウト</BusyLabel>
</button>
<!-- 画面が古いときは、文言の終わりに続けて更新ボタンを置く -->
<LiveRegion shown={error !== ""} urgent>
  <p class="flex gap-1.5 text-sm text-error">
    <WarningIcon /><span>
      {error}{#if outdated}<UpdateButton />{/if}
    </span>
  </p>
</LiveRegion>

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
