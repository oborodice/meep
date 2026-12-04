<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { autosize, resize } from './autosize'
  import { isBlank } from './memo'
  import { memos } from './memos.svelte'

  let body = $state('')
  let input: HTMLTextAreaElement
  const blank = $derived(isBlank(body))

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  onMount(() => {
    if (matchMedia('(pointer: fine)').matches) input.focus()
  })

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault()
    if (blank) return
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
  <button class="btn btn-primary" type="submit" disabled={blank}>追加</button>
</form>
