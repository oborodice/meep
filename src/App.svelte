<script lang="ts">
  import MemoCard from './lib/MemoCard.svelte'
  import MemoForm from './lib/MemoForm.svelte'
  import { memos } from './lib/memos.svelte'
</script>

<main class="mx-auto max-w-xl space-y-4 p-4">
  <MemoForm />

  <ul class="space-y-2">
    {#each memos.list as memo (memo.id)}
      <li><MemoCard {memo} /></li>
    {/each}
  </ul>
</main>
