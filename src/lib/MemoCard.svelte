<script lang="ts">
  import { autosize } from './autosize'
  import { isBlank, isTooLong, lengthLabel, type Memo } from './memo'
  import { memos } from './memos.svelte'

  let { memo }: { memo: Memo } = $props()
  let textarea: HTMLTextAreaElement

  // 本文を空(空白・改行だけを含む)にして入力欄から離れたら、カードを消す(Keep と同じ)。
  // 入力中は消さない。全部消して書き直す途中でカードが消えると困るため
  function removeIfBlank() {
    if (isBlank(memo.body)) memos.removeNow(memo.id)
  }

  // 入力欄から離れずにタブを閉じると blur が起きず、空のカードが残るため、閉じるときも同じように片付ける
  function onpagehide() {
    if (document.activeElement === textarea) removeIfBlank()
  }
</script>

<svelte:window {onpagehide} />

<article class="card bg-base-100 border border-base-300">
  <div class="card-body gap-2">
    <!-- 長すぎる本文は端末には保存するが、サーバーが受け付けないため送れない。短くすれば送られる。
         本文が長いので、気付けるよう本文より上に出す -->
    {#if isTooLong(memo.body)}
      <p class="text-sm text-error" role="alert">
        長すぎるため送れません({lengthLabel(memo.body)})。短くすると送られます
      </p>
    {/if}
    <div class="flex items-start gap-2">
      <textarea
        class="textarea textarea-ghost flex-1"
        rows="1"
        aria-label="メモ"
        value={memo.body}
        bind:this={textarea}
        oninput={(e) => memos.update(memo.id, { body: e.currentTarget.value })}
        onblur={removeIfBlank}
        {@attach autosize}
      ></textarea>
      <button
        class="btn btn-ghost btn-square btn-sm"
        type="button"
        aria-label="削除"
        onclick={() => memos.remove(memo.id)}
      >
        ×
      </button>
    </div>
  </div>
</article>
