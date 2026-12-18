<script lang="ts">
  import LiveRegion from "../../LiveRegion.svelte";
  import IconButton from "../../IconButton.svelte";
  import { keepFocus } from "../../keep-focus";
  import type { Attachments } from "./attachments.svelte";

  // 「画像を添付」のボタン(画像のアイコン。縮めている間は回る印)と、縮めていることの読み上げ。書く欄とカードで使う。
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
     押しても入力欄を選んだままにする(カードでは、入力欄から離れるとボタンごと隠れ、押せなくなるため)。
     縮めている間・上限に達したら、押せない見た目にし、押しても何もしない(IconButton の inactive。キーボードで押した後に
     disabled にすると、選択がボタンから外れ、カードでは、離れた扱いで空のカードを消してしまったため)。
     縮めている間は、アイコンを回る印に替える(押せないことと、待っていることが分かるように) -->
<IconButton
  label="画像を添付"
  size="md"
  busy={attachments.resizing}
  inactive={!attachments.canPick}
  onpointerdown={keepFocus}
  onclick={() => fileInput.click()}
>
  <path
    d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"
  />
</IconButton>
<input
  class="hidden"
  type="file"
  accept="image/*"
  multiple
  aria-label="添付する画像のファイル"
  disabled={!attachments.canPick}
  bind:this={fileInput}
  {onchange}
/>
<!-- 縮めていることは、ボタンの回る印で見せるため、文字は読み上げにだけ伝える -->
<LiveRegion shown={attachments.resizing} class="sr-only">画像を縮小しています…</LiveRegion>
