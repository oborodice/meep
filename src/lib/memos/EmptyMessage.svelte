<script lang="ts">
  // メモ・ゴミ箱が空のとき(サーバのメモをまだ受け取り終えていないときも)に伝える文言。
  // 画面の中身の残りの高さの、上下の真ん中に、ふつうの大きさで出す(小さい文字で書く欄のすぐ下に出すと、
  // 空だと伝えているのか、細かい注意なのかが分かりにくかったため)。
  // 上下の真ん中にするのは、親が中身を縦に並べ、残りの高さまで広がっているとき(上下の空きを同じだけ分ける)
  let { text }: { text: string } = $props();

  // 文ごとに行を分ける(続けて流すと、最後の「す。」だけが次の行に落ちることがあり、見栄えが悪かったため)
  const sentences = $derived(text.split(/(?<=。)/));
</script>

<!-- 1文が収まらない狭い画面では、行の長さをそろえて折る(最後の行だけが短くならないように) -->
<!-- 最後の1件を消して空になったときに選べるよう、プログラムからだけ選べるようにする(Tab ではたどらない。card-list-focus.ts) -->
<p
  class="my-auto py-8 text-center text-balance text-base-content/70"
  tabindex="-1"
  data-empty-message
>
  {#each sentences as sentence, i (i)}<span class="block">{sentence}</span>{/each}
</p>
