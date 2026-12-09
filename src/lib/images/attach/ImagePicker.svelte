<script lang="ts">
  import { keepFocus } from "../../keep-focus";
  import type { Attachments } from "./attachments.svelte";

  // 「画像を付ける」のボタンと、縮めている間の表示。書く欄とカードで使う。
  // 選んだファイルは onpick に渡す(縮めるのは呼ぶ側。書く欄は溜め、カードはすぐメモに付ける)
  let { attachments, onpick }: { attachments: Attachments; onpick: (files: File[]) => void } =
    $props();

  let fileInput: HTMLInputElement;

  function onchange() {
    const files = [...(fileInput.files ?? [])];
    // 同じファイルをもう一度選べるように、選んだものを空にする
    fileInput.value = "";
    onpick(files);
  }
</script>

<!-- ファイルを選ぶ欄は隠し、ボタンから開く(隠した欄には Tab で移れないため、キーボードでも押せるボタンにする)。
     押しても入力欄を選んだままにする(カードでは、入力欄から離れるとボタンごと隠れ、押せなくなるため) -->
<button
  class="btn btn-ghost"
  type="button"
  disabled={!attachments.canPick}
  onpointerdown={keepFocus}
  onclick={() => fileInput.click()}
>
  画像を付ける
</button>
<input
  class="hidden"
  type="file"
  accept="image/*"
  multiple
  aria-label="付ける画像のファイル"
  disabled={!attachments.canPick}
  bind:this={fileInput}
  {onchange}
/>
{#if attachments.resizing}
  <span class="text-sm" role="status">画像を縮めています…</span>
{/if}
