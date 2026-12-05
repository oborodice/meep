<script lang="ts">
  import { autosize } from '../autosize'
  import { urlAt } from './link'
  import { isBlank, isTooLong, lengthLabel, type Memo } from '../shared/memo'
  import { memos } from './memos.svelte'

  let { memo }: { memo: Memo } = $props()
  let textarea: HTMLTextAreaElement
  let linkElement = $state<HTMLAnchorElement>()

  // カーソルがある URL。入力欄を選んでいて、カーソルが URL の上にあるときだけ「リンクを開く」を出す
  // (本文は常に入力欄なので、URL そのものはリンクにできないため)
  let link = $state<string | null>(null)

  // カーソルが動いたとき(onselectionchange)と、入力欄が選び直されたとき(onfocus)に呼ぶ。
  // 後者は、リンクを開いて戻ってきたとき等、カーソルが動かないまま選び直されることがあるため
  function updateLink() {
    if (document.activeElement !== textarea) return
    // 範囲を選んでいるときは出さない(コピー等の邪魔をしないように)。
    // カーソルの位置は入力欄の中身に対する位置なので、本文も memo.body(入力の直後は古いことがある)ではなく入力欄から読む
    const { value, selectionStart, selectionEnd } = textarea
    link = selectionStart === selectionEnd ? urlAt(value, selectionStart) : null
  }

  // 入力欄から「リンクを開く」へ移るとき(Tab)は、消さずに残す
  function hideLinkUnlessTo(next: EventTarget | null) {
    if (next !== linkElement && next !== textarea) link = null
  }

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
<!-- カーソルの移動(クリック・矢印キー・入力)は、どれも選択の変化として知らされる -->
<svelte:document onselectionchange={updateLink} />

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
      <!-- 「リンクを開く」は入力欄のすぐ後に置き、Tab で入力欄から次に移れるようにする(削除より先) -->
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <textarea
          class="textarea textarea-ghost w-full"
          rows="1"
          aria-label="メモ"
          value={memo.body}
          bind:this={textarea}
          oninput={(e) => memos.update(memo.id, { body: e.currentTarget.value })}
          onfocus={updateLink}
          onblur={(e) => {
            hideLinkUnlessTo(e.relatedTarget)
            removeIfBlank()
          }}
          {@attach autosize}
        ></textarea>
        <!-- 押しても入力欄を選んだままにする(押した瞬間に入力欄から離れ、ボタンが消えてしまうのを防ぐ) -->
        {#if link}
          <a
            class="link link-primary truncate px-3 text-sm"
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            bind:this={linkElement}
            onpointerdown={(e) => e.preventDefault()}
            onblur={(e) => hideLinkUnlessTo(e.relatedTarget)}
          >
            リンクを開く: {link}
          </a>
        {/if}
      </div>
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
