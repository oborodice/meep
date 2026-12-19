<script lang="ts">
  import SignInForm from "./lib/auth/SignInForm.svelte";
  import MemoForm from "./lib/memos/MemoForm.svelte";
  import MemoList from "./lib/memos/MemoList.svelte";
  import { memos } from "./lib/memos/memos.svelte";
  import AppShell from "./lib/nav/AppShell.svelte";
  import { route } from "./lib/nav/route.svelte";
  import { session } from "./lib/auth/session.svelte";
  import SyncButton from "./lib/sync/SyncButton.svelte";
  import { syncStatus } from "./lib/sync/sync-status.svelte";
  import Notices from "./lib/Notices.svelte";
  import ThemeSelect from "./lib/theme/ThemeSelect.svelte";
  import { followThemeElsewhere } from "./lib/theme/theme";
  import SettingsMenu from "./lib/nav/SettingsMenu.svelte";
  import SignOutButton from "./lib/auth/SignOutButton.svelte";
  import TrashList from "./lib/memos/TrashList.svelte";
  import CategoryPage from "./lib/categories/CategoryPage.svelte";
  import ImageViewerHost from "./lib/images/viewer/ImageViewerHost.svelte";
  import { preventFileDrop } from "./lib/images/attach/drop.svelte";
  import { reserveBottom } from "./lib/scroll-padding";
  import { tick } from "svelte";

  // 画面の下に重ねて出す知らせに空けておく、一覧の下の余白(Notices.svelte が決める)
  let noticesSpace = $state(0);
  // 同じ高さを、ページの下で隠れる高さにする(選んだ所を、知らせの裏に止めないように。scroll-padding.ts)
  $effect(() => reserveBottom(noticesSpace));

  // いつもの画面を出したことがあるか(サインイン画面が、使っている途中に切り替わって出たのかを、SignInForm に伝える)
  let appShown = $state(!session.signInRequired);
  // サインインしたら、いつもの画面の見出し(今の画面の名前)を選ぶ。押したサインインのボタンは画面ごと消え、選択がページの頭に落ちるため。
  // 書く欄にはしない。書く欄を選ぶのはマウスが主の端末だけ(スマホではキーボードが出て邪魔なため。MemoForm.svelte)で、
  // 書く欄のない画面(ゴミ箱)もあるため。見出しなら、読み上げでもどの画面に戻ったかが分かる。
  // 書く欄が選ばれたとき(PC)は、そのままにする(書く欄の選択は、画面ができてから動くため、それを待つ)
  let wasSignInRequired = session.signInRequired;
  $effect(() => {
    const required = session.signInRequired;
    if (required === wasSignInRequired) return;
    wasSignInRequired = required;
    if (required) return;
    appShown = true;
    void tick().then(() => {
      if (document.activeElement === document.body) document.querySelector("h1")?.focus();
    });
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
     設定のメニュー(テーマ)は出さない。サインイン画面を見るのは初めての端末かサインアウトしたときくらいで、
     テーマは「自動」で端末に合い、前に選んだテーマもサインアウトで消えないため -->
{#if session.signInRequired}
  <!-- 画面の上下と左右の真ん中に、パスフレーズの欄とボタンに合う狭さ(max-w-sm。384px)で置く。
       幅は、画面の余白(p-4)の内側の囲みで決める(余白ごと決めると、欄の幅が余白の分だけ狭くなるため) -->
  <main class="flex min-h-dvh items-center justify-center p-4">
    <div class="w-full max-w-sm">
      <SignInForm interrupted={appShown} />
    </div>
  </main>
{:else}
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
      class="flex flex-1 flex-col gap-4"
      style:padding-bottom="{noticesSpace}px"
      inert={syncStatus.outdated}
    >
      {#if route.current.kind === "all"}
        <MemoForm />
        <MemoList
          list={memos.list}
          empty="メモはまだありません。上の欄から追加すると、ここに並びます。"
        />
      {:else if route.current.kind === "category"}
        <!-- カテゴリを切り替えたら、書きかけの欄ごと作り直す(ほかのカテゴリに書きかけが持ち越されないように) -->
        {#key route.current.id}
          <CategoryPage id={route.current.id} />
        {/key}
      {:else}
        <TrashList />
      {/if}
    </div>
    <Notices bind:space={noticesSpace} />
    <ImageViewerHost />
  </AppShell>
{/if}
