<script module lang="ts">
  import { isTooLong, lengthLabel, spokenLengthLabel } from "#shared/memo";

  // 本文の入力欄に付ける、知らせとの結び付け。長すぎる間は、誤りがあると印を付け、この知らせを入力欄の説明にする
  // (入力欄に戻ったときにも、読み上げで知らせが読まれるように)。id は、知らせに渡したものと同じにする
  export function tooLongInput(body: string, id: string) {
    const tooLong = isTooLong(body);
    return { "aria-invalid": tooLong, "aria-describedby": tooLong ? id : undefined };
  }
</script>

<script lang="ts">
  // 本文が長すぎるときの知らせ(長すぎる本文は、サーバが受け付けないため保存・追加しない)。
  // 書く欄とメモのカードで同じ文と見た目にする。長すぎないときは何も出さない。
  // 長い本文は入力欄が伸びて下が見えにくいため、置く側は入力欄より上に置く。
  // id: 入力欄と結び付けるための ID(入力欄には tooLongInput で付ける)
  let { body, id }: { body: string; id: string } = $props();
</script>

<!-- 文字数は、見せる形(「/」で区切る)と読み上げる文を分ける -->
{#if isTooLong(body)}
  <p class="text-sm text-error" role="alert" {id}>
    <span aria-hidden="true">メモが長すぎます（{lengthLabel(body)}）。</span>
    <span class="sr-only">メモが長すぎます（{spokenLengthLabel(body)}）。</span>
  </p>
{/if}
