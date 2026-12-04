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
        <div class="card-body flex-row items-start gap-2">
          <p class="flex-1 whitespace-pre-wrap">{memo.body}</p>
          <button
            class="btn btn-ghost btn-square btn-sm"
            type="button"
            aria-label="削除"
            onclick={() => memos.remove(memo.id)}
          >
            ×
          </button>
        </div>
      </li>
    {/each}
  </ul>
</main>
