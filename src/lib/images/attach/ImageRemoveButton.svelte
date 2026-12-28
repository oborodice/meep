<script lang="ts">
  import XIcon from "@lucide/svelte/icons/x";
  import IconButton from "../../ui/IconButton.svelte";
  import { keepFocus } from "../../focus/keep-focus";
  import { focusAfterRemoval } from "./remove-focus";

  // 画像のサムネイルの右上に重ねる「×」。書く欄(付ける前の画像)とカード(添付した画像)で使う。
  // 置く側の要素を、位置の基準にする。position は何枚目か(読み上げの名前「画像Nを削除」に使う)。
  // onremove には、キーボードで押したかを渡す。削除したことは、使う側が知らせる(隣の「×」に移ると、番号が詰まって同じ名前(「画像2を削除」等)を読み、
  // 何も起きなかったように聞こえるため)
  let { position, onremove }: { position: number; onremove: (byKeyboard: boolean) => void } =
    $props();

  // キーボードで押したとき(ボタンを選んでいる)は、外す前に、隣の「×」か本文(スマホでは「画像を添付」)を選んでおく(remove-focus.ts)。
  // 外した後に選ぶと、ボタンが消えた時点で選択がページに落ち、カードは離れたとみなして「×」を隠すため。
  // マウス・指で押したときは、入力欄を選んだままのため、そのままにする
  function remove(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
    const button = e.currentTarget;
    const byKeyboard = document.activeElement === button;
    if (byKeyboard) focusAfterRemoval(button)?.focus();
    onremove(byKeyboard);
  }
</script>

<!-- 続けて外せるように、押しても入力欄を選んだままにする。
     サムネイルの角から 4px はみ出して置くと、押せる所(IconButton の thumbnail)は上と右へ 8px 出て、本文の欄・隣の画像との間(8px)に収まる。
     サムネイルは小さいと 64px のため、真ん中(押すと拡大する所)は覆わない -->
<IconButton
  icon={XIcon}
  label="画像{position}を削除"
  size="sm"
  variant="thumbnail"
  class="absolute -top-1 -right-1"
  onpointerdown={keepFocus}
  onclick={remove}
  data-image-remove
  data-press-series="remove-image"
/>
