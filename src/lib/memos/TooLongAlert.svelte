<script lang="ts">
  import { isTooLong, lengthLabel } from "#shared/memo";

  // 本文が長すぎるときの知らせ(長すぎる本文は、サーバが受け付けないため保存・追加しない)。
  // 書く欄とメモのカードで同じ文と見た目にする。長すぎないときは何も出さない。
  // 長い本文は入力欄が伸びて下が見えにくいため、置く側は入力欄より上に置く
  let { body }: { body: string } = $props();
</script>

{#if isTooLong(body)}
  <p class="text-sm text-error" role="alert">
    メモが長すぎます（{lengthLabel(body)}）。
  </p>
{/if}
