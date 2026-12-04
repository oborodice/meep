<script lang="ts">
  import { onMount, tick } from 'svelte'
  import MemoCard from './lib/MemoCard.svelte'
  import { autosize, resize } from './lib/autosize'
  import { memos } from './lib/memos.svelte'

  let body = $state('')
  let input: HTMLTextAreaElement
  const isBlank = $derived(body.trim() === '')

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  onMount(() => {
    if (matchMedia('(pointer: fine)').matches) input.focus()
  })

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault()
    if (isBlank) return
    memos.add(body)
    body = ''
    // ボタンで追加すると選択がボタンに移るため、続けて書けるよう入力欄に戻す
    input.focus()
    // 空にした値が入力欄に反映されてから、高さを戻す
    await tick()
    resize(input)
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
    <textarea
      class="textarea w-full"
      rows="2"
      placeholder="メモを入力…"
      aria-label="メモを入力"
      bind:this={input}
      bind:value={body}
      {onkeydown}
      {@attach autosize}
    ></textarea>
    <button class="btn btn-primary" type="submit" disabled={isBlank}>追加</button>
  </form>

  <ul class="space-y-2">
    {#each memos.list as memo (memo.id)}
      <li><MemoCard {memo} /></li>
    {/each}
  </ul>
</main>
