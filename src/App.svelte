<script lang="ts">
  import LoginForm from './lib/LoginForm.svelte'
  import MemoCard from './lib/MemoCard.svelte'
  import MemoForm from './lib/MemoForm.svelte'
  import { memos } from './lib/memos.svelte'
  import { session } from './lib/session.svelte'
  import SyncStatus from './lib/SyncStatus.svelte'
  import UndoRemove from './lib/UndoRemove.svelte'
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
