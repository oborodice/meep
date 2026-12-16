<script lang="ts">
  import Icon, { CROSS } from "../../Icon.svelte";
  import { keepFocus } from "../../keep-focus";

  // 画像のサムネイルの右上に重ねる「×」。書く欄(付ける前の画像)とカード(添付した画像)で使う。
  // 置く側の要素を relative にする。n は何枚目か(読み上げの名前「画像Nを外す」に使う)
  let { n, onclick }: { n: number; onclick: () => void } = $props();
</script>

<!-- 押しても入力欄を選んだままにする(続けて外せるように。カードでは、入力欄から離れると「×」ごと隠れるため)。
     押せる所は、見た目(24px)の周りへ透明な広がり(before)で 4px ずつ広げ、「×」を真ん中にした 32px 四方にする
     (指で押しやすいように)。広がりはボタンの枠(1px)の内側から測るため、5px 外へ出す。
     サムネイルの角から 4px はみ出して置くと、押せる所は上と右へ 8px 出て、本文の欄・隣の画像との間(8px)に収まる。
     サムネイルは小さいと 64px のため、真ん中(押すと拡大する所)は覆わない -->
<button
  class="btn btn-circle btn-xs absolute -top-1 -right-1 before:absolute before:-inset-1.25"
  type="button"
  aria-label="画像{n}を削除"
  title="画像{n}を削除"
  onpointerdown={keepFocus}
  {onclick}
>
  <Icon size="sm"><path d={CROSS} /></Icon>
</button>
