<script lang="ts">
  import { autosize } from './autosize'
  import { memos, type Memo } from './memos.svelte'

  let { memo }: { memo: Memo } = $props()
</script>

<article class="card bg-base-100 border border-base-300">
  <div class="card-body flex-row items-start gap-2">
    <textarea
      class="textarea textarea-ghost flex-1 resize-none overflow-hidden"
      rows="1"
      aria-label="メモ"
      value={memo.body}
      oninput={(e) => memos.update(memo.id, { body: e.currentTarget.value })}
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
</article>
