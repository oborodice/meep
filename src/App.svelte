<script lang="ts">
  import { openDialogs } from "./lib/ui/open-dialogs";
  import SignInForm from "./lib/auth/SignInForm.svelte";
  import MemoForm from "./lib/memos/MemoForm.svelte";
  import MemoList from "./lib/memos/list/MemoList.svelte";
  import { memos } from "./lib/memos/memos.svelte";
  import AppShell from "./lib/nav/shell/AppShell.svelte";
  import { placeToRestore, startScreen } from "./lib/nav/kept-place";
  import { route } from "./lib/nav/route.svelte";
  import { session } from "./lib/auth/session.svelte";
  import { unfinishedSignOut } from "./lib/auth/unfinished-sign-out";
  import SyncButton from "./lib/sync/SyncButton.svelte";
  import { syncStatus } from "./lib/sync/sync-status.svelte";
  import Notices from "./lib/nav/shell/Notices.svelte";
  import ThemeSelect from "./lib/theme/ThemeSelect.svelte";
  import { followThemeElsewhere } from "./lib/theme/theme";
  import SettingsMenu from "./lib/nav/shell/SettingsMenu.svelte";
  import SignOutButton from "./lib/auth/SignOutButton.svelte";
  import SigningOut from "./lib/auth/SigningOut.svelte";
  import TrashList from "./lib/memos/list/TrashList.svelte";
  import CategoryPage from "./lib/categories/CategoryPage.svelte";
  import ImageViewerHost from "./lib/images/viewer/ImageViewerHost.svelte";
  import { preventFileDrop } from "./lib/images/attach/drop.svelte";
  import { reserveBottom } from "./lib/focus/scroll-padding";
  import { focusHeadingIfContentLost, focusIfLost } from "./lib/focus/lost-focus";
  import { lastInputWasPointer } from "./lib/focus/input-modality";
  import { bodyOrRow } from "./lib/memos/card-list-focus";
  import { ignoreHeldEnter } from "./lib/held-enter";
  import { ignoreHeldEscape } from "./lib/held-escape";
  import { categories } from "./lib/categories/categories.svelte";
  import { untrack } from "svelte";
  import { APP_NAME } from "./lib/app-name";
  import { ignoreStrayPresses } from "./lib/stray-press";

  $effect(ignoreStrayPresses);
  $effect(ignoreHeldEnter);
  $effect(ignoreHeldEscape);

  // 画面の下に重ねて出す知らせに空けておく、一覧の下の余白(Notices.svelte が決める)
  let noticesSpace = $state(0);
  // 同じ高さを、ページの下で隠れる高さにする(選んだ所を、知らせの裏に止めないように。scroll-padding.ts)
  $effect(() => reserveBottom(noticesSpace));

  // 書く欄の入力欄を選ぶのは、アプリを開いたとき・サインインしたときと、マウスで画面を移ったとき(リンクを押した・
  // マウスを使っていて戻る・進むを押した)だけ(MemoForm.svelte)。マウスなら、移ってすぐ書けるように。
  // キーで移ったときは選ばない。押したリンクから選択を奪い、キーでたどり直しになるため。
  // 見ていたカテゴリが消えて移ったときも選ばない(サイドバーが選び直す隣の行・CategoryPage が選ぶ見出しを奪わないように)。
  // 書く欄を作り直す前に決める(作り直した書く欄が、できたときに読むため)。ページの頭にも、並べる前に戻す。
  // 前に見ていた所から見せるときも選ばない(composerFocus)
  let focusForm = $state(true);
  // 開いた・画面を移ったときに選んでいた所(マウスで押したリンク等)
  let focusedOnOpen = document.activeElement;
  // その後、ほかの所を選んだか。ページの頭と、アプリが選ぶ見出し(サインインした後等)は、まだ選んでいないとみなす
  function focusMoved(): boolean {
    const active = document.activeElement;
    return active !== focusedOnOpen && active !== document.body && !active?.matches("h1");
  }
  // 書く欄が画面の外にあると、読み進めるキー(スペース・矢印等)が書く欄に入り、ページの頭まで戻ってしまうため。
  // 書く欄が遅れてできる間に(開いたカテゴリが、サーバから届くのを待つ間)、利用者がほかの所を選んでいたら、奪わない
  const composerFocus = () => focusForm && !placeToRestore() && !focusMoved();
  let shown = route.current;
  $effect.pre(() => {
    if (route.is(shown)) return;
    startScreen();
    focusHeadingIfContentLost();
    focusedOnOpen = document.activeElement;
    const left = shown;
    shown = route.current;
    focusForm = lastInputWasPointer() && !(left.kind === "category" && !categories.get(left.id));
  });

  // いつもの画面を出したことがあるか(サインイン画面が、使っている途中に切り替わって出たのかを、SignInForm に伝える)。
  // 一度出したら、401 でサインインが要る間も消さずに隠しておく(カーソル・取り消しの履歴・添付している途中の画像を失わないように)
  let appShown = $state(!session.signInRequired);
  // 401 でサインイン画面に切り替わったときに選んでいた所(サインインし直したら、そこに戻す)
  let focusedBefore: HTMLElement | null = null;
  // 隠す前に、開いている確かめの画面・大きく見る画面(モーダルの dialog)を閉じる。隠しても開いたままだと、
  // サインイン画面まで操作できなくなるため。閉じると選択が開いた所に戻るので、その後に選んでいる所を覚える
  $effect.pre(() => {
    if (!session.signInRequired || !appShown) return;
    untrack(() => {
      for (const dialog of openDialogs()) dialog.close();
      const active = document.activeElement;
      focusedBefore = active instanceof HTMLElement && active !== document.body ? active : null;
    });
  });
  // ほかのタブでサインインして切り替わったら、初めてできる書く欄も選ばない(下の、選んでいた所に戻すときと同じ理由)。
  // 書く欄を作る前に決める
  $effect.pre(() => {
    if (!session.signInRequired && session.signedInByOtherTab) focusForm = false;
  });
  // サインインしたら、401 の前に選んでいた所に戻す。なければ(初めてのサインイン・ページの頭だった)、いつもの画面の見出し
  // (今の画面の名前)を選ぶ。押したサインインのボタンは画面ごと消え、選択がページの頭に落ちるため。
  // 書く欄にはしない。書く欄を選ぶのはマウスが主の端末だけ(スマホではキーボードが出て邪魔なため。MemoForm.svelte)で、
  // 書く欄のない画面(ゴミ箱)もあるため。見出しなら、読み上げでもどの画面に戻ったかが分かる。
  // 書く欄が選ばれたとき(初めてのサインインの PC)は、そのままにする(書く欄の選択は、画面ができてから動くため、それを待つ)。
  // ほかのタブでサインインしたときは、カードの中にいたならそのカードの行、ほかは見出しを選ぶ。ここでパスフレーズを
  // 打っている途中かもしれず、選んでいた所に戻すと、続きが本文に入って送られたり、ボタンを押したりするため
  let wasSignInRequired = session.signInRequired;
  $effect(() => {
    const required = session.signInRequired;
    if (required === wasSignInRequired) return;
    wasSignInRequired = required;
    if (required) return;
    appShown = true;
    const before = focusedBefore;
    focusedBefore = null;
    void focusIfLost(() => [session.signedInByOtherTab ? bodyOrRow(before, false) : before]);
  });

  // 401 でサインイン画面を出している間は、タブの題をアプリ名だけにし、サインインし直したら戻す
  // (いつもの画面を隠しても、題は AppShell が付けた今の画面の名前のままのため)
  $effect(() => {
    if (!session.signInRequired || !appShown) return;
    const title = untrack(() => document.title);
    document.title = APP_NAME;
    return () => (document.title = title);
  });
</script>

<!-- 書く欄・カードの外にファイルを落としても、ブラウザがそのファイルを開いて、アプリから離れないように。
     ほかのタブで選び直したテーマは、サインイン画面でも当てる(テーマの選択欄はサインイン画面にないため、ここで受ける) -->
<svelte:window
  ondragover={preventFileDrop}
  ondrop={preventFileDrop}
  onstorage={followThemeElsewhere}
/>

<!-- サーバがサインインを求めたら(401)、サインイン画面だけを出す。サインインできたら、いつもの画面に戻る。
     サインアウトを終えている間は、まだ出さない(使えない画面の後ろで、欄を選ばないように)。終えられなかったときは、
     サインインが切れたとは伝えない。
     設定のメニュー(テーマ)は出さない。サインイン画面を見るのは初めての端末かサインアウトしたときくらいで、
     テーマは「自動」で端末に合い、前に選んだテーマもサインアウトで消えないため -->
{#if session.signInRequired && !session.finishingSignOut}
  <!-- 画面の上下と左右の真ん中に、パスフレーズの欄とボタンに合う狭さ(384px)で置く。
       幅は、画面の余白の内側の囲みで決める(余白ごと決めると、欄の幅が余白の分だけ狭くなるため) -->
  <main class="flex min-h-dvh items-center justify-center p-4">
    <div class="w-full max-w-sm">
      <SignInForm interrupted={appShown && !unfinishedSignOut.exists} />
    </div>
  </main>
{/if}
<!-- サインイン画面を出している間は、いつもの画面を消さずに隠し、選べず読み上げられないようにする(inert)。
     囲みは並びに関わらせない(中身を親の並びに直接置く) -->
{#if appShown || !session.signInRequired}
  <div class="contents" hidden={session.signInRequired} inert={session.signInRequired}>
    <AppShell>
      {#snippet actions()}
        <SyncButton />
        <SettingsMenu>
          <ThemeSelect />
          <hr class="border-line" />
          <SignOutButton />
        </SettingsMenu>
      {/snippet}

      <!-- 画面が古い(サーバが 409 を返した)間は、書く欄・カードを操作できなくする(inert。取り消しは Notices.svelte で同じく止める)。書いても送れず、
           端末に溜まり続けるため(端末に保存する形を変える版では、更新したときに消える)。同期の知らせの更新ボタンは、この外(Notices.svelte)に置く -->
      <!-- 縦に並べ、残りの高さまで広げる(メモがないときの文言を、残りの高さの上下の真ん中に出すため) -->
      <div
        class="flex flex-1 flex-col gap-gutter"
        style:padding-bottom="{noticesSpace}px"
        inert={syncStatus.outdated}
      >
        {#if route.current.kind === "all"}
          <MemoForm focusOnOpen={composerFocus()} />
          <MemoList
            list={memos.list}
            empty="メモはまだありません。上の欄から追加すると、ここに並びます。"
          />
        {:else if route.current.kind === "category"}
          <!-- カテゴリを切り替えたら、書く欄ごと作り直す(ほかのカテゴリに書きかけが持ち越されず、そのカテゴリの書きかけが出るように。
               書きかけは drafts.svelte.ts が持ち、画面を移っても残る) -->
          {#key route.current.id}
            <CategoryPage id={route.current.id} focusOnOpen={composerFocus()} />
          {/key}
        {:else if route.current.kind === "trash"}
          <TrashList />
        {:else}
          <!-- 画面を足したら、ここで型チェックが止まる(足した画面に、ほかの画面の中身が出ないように) -->
          {route.current satisfies never}
        {/if}
      </div>
      <ImageViewerHost />
      {#snippet notices(actionsCovered: boolean)}
        <Notices bind:space={noticesSpace} {actionsCovered} />
      {/snippet}
    </AppShell>
  </div>
{/if}
{#if session.signingOut || session.finishingSignOut}
  <SigningOut />
{/if}
