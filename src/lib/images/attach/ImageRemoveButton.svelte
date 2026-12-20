<script lang="ts">
  import Icon, { CROSS } from "../../ui/Icon.svelte";
  import { keepFocus } from "../../focus/keep-focus";
  import { tooltip } from "../../ui/tooltip";
  import { focusAfterRemoval } from "./remove-focus";
  import { announce } from "../../ui/Announcer.svelte";

  // 画像のサムネイルの右上に重ねる「×」。書く欄(付ける前の画像)とカード(添付した画像)で使う。
  // 置く側の要素を relative にする。position は何枚目か(読み上げの名前「画像Nを削除」に使う)
  let { position, onremove }: { position: number; onremove: () => void } = $props();

  // キーボードで押したとき(ボタンを選んでいる)は、外す前に、隣の「×」か本文を選んでおく(remove-focus.ts)。
  // 外した後に選ぶと、ボタンが消えた時点で選択がページに落ち、カードは離れたとみなして「×」を隠すため。
  // マウス・指で押したときは、入力欄を選んだままのため、そのままにする
  function remove(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
    const button = e.currentTarget;
    if (document.activeElement === button) focusAfterRemoval(button)?.focus();
    onremove();
    // 隣の「×」に移ると、番号が詰まって同じ名前(「画像2を削除」等)を読み、何も起きなかったように聞こえるため
    announce("画像を削除しました。");
  }
</script>

<!-- 続けて外せるように、押しても入力欄を選んだままにする。
     押せる所は、見た目(24px)の周りへ透明な広がり(before)で 4px ずつ広げ、「×」を真ん中にした 32px 四方にする
     (指で押しやすいように)。広がりはボタンの枠(1px)の内側から測るため、5px 外へ出す。
     サムネイルの角から 4px はみ出して置くと、押せる所は上と右へ 8px 出て、本文の欄・隣の画像との間(8px)に収まる。
     サムネイルは小さいと 64px のため、真ん中(押すと拡大する所)は覆わない -->
<button
  class="btn btn-circle btn-xs absolute -top-1 -right-1 before:absolute before:-inset-1.25"
  type="button"
  aria-label="画像{position}を削除"
  {@attach tooltip()}
  onpointerdown={keepFocus}
  onclick={remove}
  data-image-remove
>
  <Icon size="sm"><path d={CROSS} /></Icon>
</button>
