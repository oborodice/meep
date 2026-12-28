<script lang="ts">
  import ImageIcon from "@lucide/svelte/icons/image";
  import IconButton from "../../ui/IconButton.svelte";
  import { keepFocus } from "../../focus/keep-focus";
  import type { Attachments } from "./attachments.svelte";

  // 「画像を添付」のボタン(画像のアイコン。縮めている間は回る印)。書く欄とカードで使う(添付していることの読み上げは ResizeStatus)。
  // 選んだファイルは onpick に渡す(縮めるのは呼ぶ側。書く欄は溜め、カードはすぐメモに付ける)
  let { attachments, onpick }: { attachments: Attachments; onpick: (files: File[]) => void } =
    $props();

  let fileInput: HTMLInputElement;

  // 選んだファイルを受け取る。ファイルを選ぶ画面を開いている間に、ほかの端末・タブの変更でカードや書く欄が消えても受け取り、
  // どうするかは呼ぶ側に任せる(黙って捨てないように)。onchange では受け取れない(Svelte は、change をページの根元で受けるため、
  // ページから外れた欄の分は届かない)。欄が消えても外さず、欄と一緒に片付くのに任せる
  function receivePicked(input: HTMLInputElement) {
    input.addEventListener("change", () => {
      const files = [...(input.files ?? [])];
      // 同じファイルをもう一度選べるように、選んだものを空にする
      input.value = "";
      onpick(files);
    });
  }
</script>

<!-- ファイルを選ぶ欄は隠し、ボタンから開く(隠した欄には Tab で移れないため、キーボードでも押せるボタンにする)。
     縮めている間・上限に達したら、押せない見た目にし、押しても何もしない(IconButton の inactive。キーボードで押した後に
     disabled にすると、選択がボタンから外れ、カードでは、離れた扱いで空のカードを消してしまったため)。
     縮めている間は、アイコンを回る印に替える(押せないことと、待っていることが分かるように) -->
<IconButton
  icon={ImageIcon}
  label="画像を添付"
  size="md"
  busy={attachments.resizing}
  inactive={!attachments.canPick}
  data-image-pick
  onpointerdown={keepFocus}
  onclick={() => fileInput.click()}
/>
<input
  class="hidden"
  type="file"
  accept="image/*"
  multiple
  aria-label="添付する画像のファイル"
  disabled={!attachments.canPick}
  bind:this={fileInput}
  {@attach receivePicked}
/>
