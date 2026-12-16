<script lang="ts">
  import Icon, { CROSS } from "../../Icon.svelte";
  import { keepFocus } from "../../keep-focus";

  // 画像のサムネイルの右上に重ねる「×」。書く欄(付ける前の画像)とカード(添付した画像)で使う。
  // 置く側の要素を relative にする。n は何枚目か(読み上げの名前「画像Nを外す」に使う)
  let { n, onclick }: { n: number; onclick: () => void } = $props();
</script>

<!-- 押しても入力欄を選んだままにする(続けて外せるように。カードでは、入力欄から離れると「×」ごと隠れるため) -->
<button
  class="btn btn-circle btn-xs absolute -top-2 -right-2"
  type="button"
  aria-label="画像{n}を削除"
  title="画像{n}を削除"
  onpointerdown={keepFocus}
  {onclick}
>
  <Icon size="sm"><path d={CROSS} /></Icon>
</button>
