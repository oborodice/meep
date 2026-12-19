<script lang="ts" module>
  // 「!」の入った三角(注意)の線
  export const WARNING =
    "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3ZM12 9v4M12 17h.01";
</script>

<script lang="ts">
  import Icon from "./Icon.svelte";

  // 赤の知らせ(利用者が何かをする番)の文の前に置く印。色が見分けにくくても、ほかの知らせと形で見分けられるように。
  // 置く側は、文と横に並べる(文は別の要素にし、折り返した行を印の下に回さない)。
  // 文(14px・行の高さ20px)の1行目の真ん中にそろえる。文が何行になっても、印は頭に置く。
  // 急ぎかどうかは読み上げの囲み(role="alert")で伝わるため、印は読まない(Icon が読み上げから外す)
</script>

<Icon size="sm" class="mt-0.5 shrink-0 self-start"><path d={WARNING} /></Icon>
