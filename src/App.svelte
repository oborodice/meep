<script lang="ts">
  import { memos } from './lib/memos.svelte'

  let body = $state('')

  function onsubmit(e: SubmitEvent) {
    e.preventDefault()
    memos.add(body)
    body = ''
  }
</script>

<main class="mx-auto max-w-xl space-y-4 p-4">
  <form class="space-y-2" {onsubmit}>
    <textarea class="textarea w-full" bind:value={body} placeholder="メモ"></textarea>
    <button class="btn btn-primary" type="submit">追加</button>
  </form>

  <ul class="space-y-2">
    {#each memos.list as memo (memo.id)}
      <li class="card bg-base-100 border border-base-300">
        <div class="card-body whitespace-pre-wrap">{memo.body}</div>
      </li>
    {/each}
  </ul>
</main>
