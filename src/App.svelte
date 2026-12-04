<script lang="ts">
  import MemoCard from './lib/MemoCard.svelte'
  import { memos } from './lib/memos.svelte'

  let body = $state('')
  const isBlank = $derived(body.trim() === '')

  function onsubmit(e: SubmitEvent) {
    e.preventDefault()
    if (isBlank) return
    memos.add(body)
    body = ''
  }
</script>

<main class="mx-auto max-w-xl space-y-4 p-4">
  <form class="space-y-2" {onsubmit}>
    <textarea class="textarea w-full" bind:value={body} placeholder="メモ"></textarea>
    <button class="btn btn-primary" type="submit" disabled={isBlank}>追加</button>
  </form>

  <ul class="space-y-2">
    {#each memos.list as memo (memo.id)}
      <li><MemoCard {memo} /></li>
    {/each}
  </ul>
</main>
