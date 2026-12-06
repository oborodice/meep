<script lang="ts">
  import LoginForm from "./lib/auth/LoginForm.svelte";
  import MemoCard from "./lib/memos/card/MemoCard.svelte";
  import MemoForm from "./lib/memos/MemoForm.svelte";
  import { memos } from "./lib/memos/memos.svelte";
  import AppShell from "./lib/nav/AppShell.svelte";
  import { route } from "./lib/nav/route.svelte";
  import { session } from "./lib/auth/session.svelte";
  import SyncButton from "./lib/sync/SyncButton.svelte";
  import SyncStatus from "./lib/sync/SyncStatus.svelte";
  import UndoTrash from "./lib/memos/UndoTrash.svelte";
  import ThemeSelect from "./lib/theme/ThemeSelect.svelte";
  import TrashList from "./lib/memos/TrashList.svelte";
</script>

<!-- サーバーがログインを求めたら(401)、ログイン画面だけを出す(テーマは選べる)。ログインできたら、いつもの画面に戻る -->
{#if session.loginRequired}
  <main class="mx-auto max-w-xl space-y-4 p-4">
    <div class="flex justify-end">
      <ThemeSelect />
    </div>
    <LoginForm />
  </main>
{:else}
  <AppShell>
    {#snippet actions()}
      <SyncButton />
      <ThemeSelect />
    {/snippet}

    <SyncStatus />
    {#if route.current === "all"}
      <MemoForm />
      <!-- メモがないときの表示は、端末の保存から読み終えてから出す(読み込みの間に一瞬出ないように) -->
      {#if memos.list.length > 0}
        <ul class="space-y-2">
          {#each memos.list as memo (memo.id)}
            <li><MemoCard {memo} /></li>
          {/each}
        </ul>
      {:else if memos.loaded}
        <p class="text-sm text-base-content/70">
          メモはまだありません。上の欄に書くと、ここに並びます
        </p>
      {/if}
    {:else}
      <TrashList />
    {/if}

    <UndoTrash />
  </AppShell>
{/if}
