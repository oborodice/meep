<script lang="ts">
  import SignInForm from "./lib/auth/SignInForm.svelte";
  import MemoForm from "./lib/memos/MemoForm.svelte";
  import MemoList from "./lib/memos/MemoList.svelte";
  import { memos } from "./lib/memos/memos.svelte";
  import AppShell from "./lib/nav/AppShell.svelte";
  import { route } from "./lib/nav/route.svelte";
  import { session } from "./lib/auth/session.svelte";
  import SyncButton from "./lib/sync/SyncButton.svelte";
  import SyncStatus from "./lib/sync/SyncStatus.svelte";
  import { syncStatus } from "./lib/sync/sync-status.svelte";
  import UndoTrash from "./lib/memos/UndoTrash.svelte";
  import ThemeSelect from "./lib/theme/ThemeSelect.svelte";
  import SettingsMenu from "./lib/nav/SettingsMenu.svelte";
  import SignOutButton from "./lib/auth/SignOutButton.svelte";
  import TrashList from "./lib/memos/TrashList.svelte";
  import CategoryPage from "./lib/categories/CategoryPage.svelte";
  import ImageViewerHost from "./lib/images/viewer/ImageViewerHost.svelte";
  import { preventFileDrop } from "./lib/images/attach/drop.svelte";
</script>

<!-- 書く欄・カードの外にファイルを落としても、ブラウザがそのファイルを開いて、アプリから離れないように -->
<svelte:window ondragover={preventFileDrop} ondrop={preventFileDrop} />

<!-- サーバーがサインインを求めたら(401)、サインイン画面だけを出す(設定のメニューで、テーマは選べる)。サインインできたら、いつもの画面に戻る -->
{#if session.signInRequired}
  <main class="mx-auto max-w-xl space-y-4 p-4">
    <div class="flex justify-end">
      <SettingsMenu>
        <ThemeSelect />
      </SettingsMenu>
    </div>
    <SignInForm />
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

    <SyncStatus />
    <!-- 画面が古い(サーバーが 409 を返した)間は、書く欄・カードを操作できなくする(inert)。書いても送れず、
         端末に溜まり続けるため(端末に保存する形を変える版では、更新したときに消える)。同期の行の更新ボタンは、この外に置く -->
    <!-- 縦に並べ、残りの高さまで広げる(メモがないときの文言を、残りの高さの上下の真ん中に出すため) -->
    <div class="flex flex-1 flex-col gap-4" inert={syncStatus.outdated}>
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

      <UndoTrash />
    </div>
    <ImageViewerHost />
  </AppShell>
{/if}
