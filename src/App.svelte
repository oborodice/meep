<script lang="ts">
  import LoginForm from './lib/auth/LoginForm.svelte'
  import MemoCard from './lib/memos/MemoCard.svelte'
  import MemoForm from './lib/memos/MemoForm.svelte'
  import { memos } from './lib/memos/memos.svelte'
  import { session } from './lib/auth/session.svelte'
  import SyncStatus from './lib/sync/SyncStatus.svelte'
  import UndoRemove from './lib/memos/UndoRemove.svelte'
</script>

<main class="mx-auto max-w-xl space-y-4 p-4">
  <!-- サーバーがログインを求めたら(401)、ログイン画面だけを出す。ログインできたら、いつもの画面に戻る -->
  {#if session.loginRequired}
    <LoginForm />
  {:else}
    <SyncStatus />
    <MemoForm />

    <ul class="space-y-2">
      {#each memos.list as memo (memo.id)}
        <li><MemoCard {memo} /></li>
      {/each}
    </ul>

    <UndoRemove />
  {/if}
</main>
