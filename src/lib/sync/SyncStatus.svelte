<script module lang="ts">
  let shownUpdateButton: HTMLButtonElement | undefined;

  // 画面が古いと伝える知らせの文(更新ボタンを含む)。止めた所の代わりに選ぶ。
  // 出ていない・止めた所にある・ボタンが Tab で止まらない(狭い画面でサイドバーを引き出している間。裏に隠れる)ときは undefined
  export function focusableOutdatedNotice(): HTMLElement | undefined {
    if (
      !shownUpdateButton?.isConnected ||
      shownUpdateButton.closest("[inert]") ||
      shownUpdateButton.tabIndex === -1
    )
      return undefined;
    return shownUpdateButton.closest<HTMLElement>("[data-notice-text]") ?? undefined;
  }

  let readNoticeText: (() => string | undefined) | undefined;

  // 今出している知らせの文(出していなければ undefined)。同期ボタンが、結果を知らせに出せるかを見る(SyncButton.svelte)
  export function shownNoticeText(): string | undefined {
    return readNoticeText?.();
  }
</script>

<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { session } from "../auth/session.svelte";
  import { rereadWhenReadable } from "../ui/reread.svelte";
  import WarningIcon from "../ui/WarningIcon.svelte";
  import LiveRegion, { NOTICE_BOX } from "../ui/LiveRegion.svelte";
  import { isAttaching } from "../images/attach/attachments.svelte";
  import { firstReceipt } from "./first-receipt.svelte";
  import { OUTDATED_MESSAGE } from "./outdated";
  import { STALE_AFTER_DAYS } from "./stale";
  import { syncStatus } from "./sync-status.svelte";
  import UpdateButton from "./UpdateButton.svelte";
  import { reloadPage } from "../reload";

  // actionsCovered: 更新ボタンがサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)
  let { actionsCovered = false }: { actionsCovered?: boolean } = $props();

  // action: 文の終わりに続けて置くボタン(update: 新しい版に切り替える、reload: 読み込み直す)
  interface Notice {
    text: string;
    urgent: boolean;
    action?: "update" | "reload";
  }

  // 止まったタブは、利用者にしか動かせないため、そのタブが待たせていることがあるときに、知らせの文に続ける
  const SHOW_OR_CLOSE_OTHER_TABS =
    "ほかのタブでも開いているときは、そのタブを表示するか閉じてください。";

  // 送れていない知らせは、未送信のメモ・画像があるときだけ出す。送れている・送っている途中(すぐ終わる)は何も出さない。
  // 送信待ちが STALE_AFTER_DAYS(日)より長く残っていたら、理由を問わず目立たせて出す(裏で詰まっていることに気付けるように)。
  // ほかのタブを長く待っているときは、その前に出す(待っている間は、つながっても、送り直しても送れないため)。
  // サーバのメモを一度も受け取り終えていない間(新しい端末)は、送れていない知らせの次に、受け取っていること・受け取れていないことを出す(メモが消えた・並んでいるメモで全部だと思われないように)。
  // 受け取り終えたことのある端末では、長く受け取れていないときだけ、同じ所に出す(並んでいるメモが、古いままかもしれないため)。
  // 同期ボタンを押した結果は、どの知らせもないときだけ、しばらく出す(どれも、結果より詳しいため。ほかの知らせが出たままなら、
  // 結果は読み上げだけに伝える。SyncButton.svelte)。
  // 画面が古いときは、何よりも先に、更新ボタンと一緒に出す(送ることも受け取ることもできず、利用者が更新する番のため)。
  // 更新するまで、メモの追加・編集は止める(App.svelte)ため、そのことも伝える
  // 起動したときに端末から読み込めなかったときは、画面が古いときの次に、再読み込みのボタンと一緒に出す
  // (一覧が空に見え、保存したメモが消えたと思われないように。保存の失敗より先にするのは、そちらはこれの結果のことがあるため)。
  // 端末への保存に失敗したときは、その次に出す(打った内容が残らないことを、早く伝えるため)
  const notice = $derived(
    outdatedNotice() ??
      loadFailedNotice() ??
      saveFailedNotice() ??
      waitingLongNotice() ??
      unsentNotice() ??
      receivingNotice() ??
      resultNotice(),
  );
  readNoticeText = () => notice?.text;
  onDestroy(() => (readNoticeText = undefined));

  // 確かめの画面・大きく見る画面が開いている間・サインイン画面を出している間に変わった知らせは、終わったときに文を入れ直して読ませる。
  // ただし、画面が古い知らせでは、dialog も同時に閉じ(close-when-outdated.svelte.ts)、閉じた後の変化として読まれるため、入れ直さない
  // (下で文を選んでいることもあり、入れ直すと選択が落ちる)。サインアウトの最中の画面(SigningOut.svelte)は、古くなっても閉じないため、
  // その間に出たものは入れ直す(untrack は、サインアウトが終わったときに、読ませる前に、読んだことにしないため)
  // 囲みは2つあるが、同じ所に並び、一緒に止まるため、片方だけを見る
  let region = $state<HTMLElement>();
  const reread = rereadWhenReadable(
    () => notice?.text,
    () => region,
    () => syncStatus.outdated && !untrack(() => session.signingOut),
  );

  // 画面が古くなったら、止めた所(App.svelte の書く欄・カード等。inert)を選んでいた人は、知らせの文を選ぶ。
  // 止めた所からは選択がページの頭に落ち、キーボードでは知らせまでたどり直すことになるため。
  // 更新ボタンにはしない。書いている途中の人は気付かずに打ち続け、次の Space・Enter で更新ボタンを押してしまうため
  // (ボタンは文の終わりにあり、次の Tab で選べる)。
  // 止めていない所(名前を変えている途中の入力欄・設定のメニュー等)を選んでいたら、そのままにする。
  // サイドバーの裏に隠れている間(狭い画面で引き出している間)は選ばず、AppShell.svelte が選ぶ。
  // 隠れているかは、出たときに見るだけにする(引き出しを閉じたときに選び直すのは、AppShell.svelte に任せる)
  let updateButton = $state<HTMLButtonElement>();
  $effect(() => {
    shownUpdateButton = updateButton;
    if (document.activeElement?.closest("[inert]")) focusableOutdatedNotice()?.focus();
    // 知らせが消えたら(サインイン画面に替わった等)、消えたボタンを残さない
    return () => {
      if (shownUpdateButton === updateButton) shownUpdateButton = undefined;
    };
  });

  function outdatedNotice(): Notice | null {
    if (!syncStatus.outdated) return null;
    const unsent = syncStatus.pending > 0 ? "未送信のメモは、更新した後に送信します。" : "";
    // 書きかけも打った内容も端末に残してあるため、ふだんは更新しても消えない。残せていないときだけ、黙って消さないように伝える
    // (カードの長すぎる本文と、書いている途中のカテゴリの名前は残していないが、ここでは伝えていない)
    const unsaved = syncStatus.writesFailing
      ? "この端末に保存できていない内容は、更新すると消えます。"
      : "";
    // 画像は、縮め終えてから端末に残すため(カードでは、残し終えたら、この文は消える)。画面には、縮めているとは出さないため、「添付」と言う
    const attaching = isAttaching() ? "添付が終わっていない画像は、更新すると消えます。" : "";
    return {
      text: `${OUTDATED_MESSAGE}更新するまで、メモの追加や編集はできません。${unsent}${unsaved}${attaching}`,
      urgent: true,
      action: "update",
    };
  }

  function loadFailedNotice(): Notice | null {
    if (!syncStatus.loadFailure) return null;
    const otherTabs = syncStatus.loadFailure === "timedOut" ? SHOW_OR_CLOSE_OTHER_TABS : "";
    // 保存にも失敗していたら、データベースを開けていないことが多く、打った内容は残らない。
    // 保存の失敗の知らせは、これの後ろに隠れるため、ここで伝える(残っていると思って再読み込みし、打った内容をなくさないように)
    const unsaved = syncStatus.ownSaveFailed
      ? "新しく書いた内容も、この端末に保存できていません。"
      : "";
    return {
      text: `この端末に保存したメモを読み込めませんでした。${otherTabs}${unsaved}`,
      urgent: true,
      action: "reload",
    };
  }

  function saveFailedNotice(): Notice | null {
    if (!syncStatus.saveFailed) return null;
    // 空きがあっても、ブラウザが閉じた接続を、読み込み直すまで開き直せないことがある(古い Safari での報告がある。手元では確かめていない)。
    // インストールしたアプリには、再読み込みのボタンがないため、「開き直す」と言う
    return {
      text: "この端末に保存できませんでした。端末の空き容量を確認してください。空きがあるときは、書いた内容をコピーしてから、アプリを開き直してください。",
      urgent: true,
    };
  }

  // ほかのタブがたくさんの画像を送っているだけのこともあるため、そのときも合う文言にし、
  // 送信待ちが STALE_AFTER_DAYS(日)より長く残っていなければ、急ぎにはしない
  function waitingLongNotice(): Notice | null {
    if (!syncStatus.waitingLong) return null;
    return {
      text: `同期に時間がかかっています。${SHOW_OR_CLOSE_OTHER_TABS}`,
      urgent: syncStatus.heldBy === "stale",
    };
  }

  // 送信待ちが画像だけのとき(メモを送った後に画像を積み直したとき)も出す(ほかの端末では、届くまで画像が壊れて見えるため)
  function pendingNotice(): Notice | null {
    const { pending, imagesPending, heldBy } = syncStatus;
    if (pending === 0 && !imagesPending) return null;
    switch (heldBy) {
      case null:
        return null;
      // 長く残っているのは、そのうちの1つだけのことも、件数に数えない画像のこともあるため、日数を件数に掛けない。
      // つながっていてもサーバがエラーを返し続けていることがあり、どちらかは記録していないため、両方を確かめるよう伝える
      case "stale":
        return {
          text:
            pending > 0
              ? `未送信のメモが${pending}件あります。${STALE_AFTER_DAYS}日以上残っているものがあるため、通信の状態とサーバを確認してください。`
              : `未送信の画像が、${STALE_AFTER_DAYS}日以上残っています。通信の状態とサーバを確認してください。`,
          urgent: true,
        };
      case "offline":
        return {
          text:
            pending > 0
              ? `オフラインです。未送信のメモ${pending}件は、オンラインに復帰したら送信します。`
              : "オフラインです。未送信の画像は、オンラインに復帰したら送信します。",
          urgent: false,
        };
      case "failing":
        return {
          text:
            pending > 0
              ? `未送信のメモが${pending}件あります。自動で再送信しています。`
              : "未送信の画像があります。自動で再送信しています。",
          urgent: false,
        };
    }
  }

  // 送れていない知らせに、メモを受け取り終えていないことも足す(受け取りの知らせは、これの後ろに隠れるため)
  function unsentNotice(): Notice | null {
    const unsent = pendingNotice();
    if (!unsent || !receivingNotice()) return unsent;
    return { ...unsent, text: `${unsent.text}メモの受け取りも、まだ終わっていません。` };
  }

  function receivingNotice(): Notice | null {
    switch (firstReceipt.state) {
      case null:
        return syncStatus.receiveFailingLong
          ? { text: "メモを受け取れていません。自動で再度受け取ります。", urgent: false }
          : null;
      case "offline":
        return {
          text: "オフラインです。オンラインに復帰したらメモを受け取ります。",
          urgent: false,
        };
      case "failing":
        return { text: "メモをまだ受け取れていません。自動で再度受け取ります。", urgent: false };
      case "receiving":
        return { text: "メモを受け取っています。", urgent: false };
    }
  }

  function resultNotice(): Notice | null {
    if (syncStatus.result === "done") return { text: "同期しました。", urgent: false };
    // 自動で行うのは sync.ts。オンラインに戻ったときと、画面が表にある間の一定間隔(表のタブのうち1つが受け持つ)。
    // オフラインも、受け取れるまで出したままのため、オンラインに戻った後も正しい文にする
    if (syncStatus.result === "offline")
      return {
        text: "オフラインのため、同期できませんでした。自動で再度同期します。",
        urgent: false,
      };
    if (syncStatus.result === "failed")
      return { text: "同期できませんでした。自動で再度同期します。", urgent: false };
    return null;
  }
</script>

<!-- 画面の下に重ねて出す知らせの1つ(Notices.svelte。出し入れで、書く欄や一覧がずれないように)。
     ふだんは自動で送り直し、利用者がすることはないため、目立つ色(赤・黄)にせず控えめな色にする。
     ほかのタブを長く待っているときは、利用者がすることがあるが、待てば済むことも多いため、控えめな色のままにする。
     長く(STALE_AFTER_DAYS)送れていないとき・画面が古いときは、利用者が何かをする番なので、赤にし、文の前に注意の印を付ける
     (色の見分けにくい人にも、ふだんの知らせと違うと分かるように。ほかの赤の知らせも同じ)。
     画面が古いときは、更新ボタンを文言の終わりに続けて置く(離して置くと、何のためのものか分かりにくかったため)。
     読み込めなかったときの再読み込みのボタンも、同じ形で置く(「更新する」は新しい版に切り替えることなので、別の名前にする)。
     入れ直して読ませるとき(reread)は、枠ではなく文だけを替える(枠ごと替えると、出るときの動きがもう一度動くため)。
     文言とボタンは1つの span に入れ、知らせの枠(中を横に並べる)の中でも、文として続けて折り返す -->
<!-- 読み上げの囲みは、急ぎ(赤。読んでいる途中でもすぐ読む)とふだん(今の読み上げの後に読む)の2つを置き、
     知らせの急ぎかどうかで、どちらかに入れる(LiveRegion.svelte。囲みの種類は途中で変えられないため) -->
{#snippet body()}
  <div
    class={[NOTICE_BOX, "gap-1.5 text-sm", notice?.urgent ? "text-error" : "text-base-content/70"]}
  >
    {#if notice?.urgent}<WarningIcon />{/if}{#key reread.count}
      <span tabindex="-1" data-notice-text>
        {notice?.text}{#if notice?.action === "update"}
          <UpdateButton bind:element={updateButton} covered={actionsCovered} />
        {:else if notice?.action === "reload"}
          <button
            type="button"
            class="link text-left"
            tabindex={actionsCovered ? -1 : undefined}
            onclick={reloadPage}
          >
            再読み込みする
          </button>
        {/if}
      </span>
    {/key}
  </div>
{/snippet}
<LiveRegion shown={notice?.urgent === true} urgent bind:element={region}>
  {@render body()}
</LiveRegion>
<LiveRegion shown={notice?.urgent === false}>{@render body()}</LiveRegion>
