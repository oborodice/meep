<script lang="ts">
  import { DOWNLOAD } from "../../ui/Icon.svelte";
  import IconButton from "../../ui/IconButton.svelte";
  import { keepFocus } from "../../focus/keep-focus";

  // カードを選んでいる間、サムネイルの左下に重ねるダウンロードのボタン。「×」と同じ形にする。
  // 置く側の要素を、位置の基準にする。position は何枚目か(読み上げの名前「画像Nをダウンロード」に使う)。
  // ondownload が済むまでは押せなくし、待っていることを伝える(読んで保存するのは、並べる側)
  let { position, ondownload }: { position: number; ondownload: () => Promise<void> } = $props();

  let busy = $state(false);

  async function onclick() {
    busy = true;
    try {
      await ondownload();
    } finally {
      busy = false;
    }
  }
</script>

<!-- 押しても入力欄を選んだままにする(カードから離れたとみなされ、ボタンごと隠れないように)。
     「×」と違い、角から 4px 内側に置き、押せる所(32px 四方)をサムネイルの中に収める
     (外へはみ出すと、隣・次の段の画像の「×」の押せる所と、画像の間(8px)で重なるため)。
     「×」と対角(左下)に置き、押し間違えにくくする -->
<IconButton
  label="画像{position}をダウンロード"
  size="sm"
  variant="thumbnail"
  class="absolute bottom-1 left-1"
  {busy}
  inactive={busy}
  onpointerdown={keepFocus}
  {onclick}
>
  <path d={DOWNLOAD} />
</IconButton>
