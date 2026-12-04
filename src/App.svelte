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

  // Ctrl+Enter(Mac は Cmd+Enter)で追加する。Enter だけなら改行
  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return
    e.preventDefault()
    e.currentTarget.form?.requestSubmit()
  }
</script>

<main class="mx-auto max-w-xl space-y-4 p-4">
  <form class="space-y-2" {onsubmit}>
    <textarea class="textarea w-full" bind:value={body} placeholder="メモ" {onkeydown}></textarea>
    <button class="btn btn-primary" type="submit" disabled={isBlank}>追加</button>
  </form>

  <ul class="space-y-2">
    {#each memos.list as memo (memo.id)}
      <li><MemoCard {memo} /></li>
    {/each}
  </ul>
</main>
