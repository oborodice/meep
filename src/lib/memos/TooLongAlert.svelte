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
  import WarningIcon from "../ui/WarningIcon.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";

  // 本文が長すぎるときの知らせ(長すぎる本文は、サーバが受け付けないため保存・追加しない)。
  // 書く欄とメモのカードで同じ文と見た目にする。長すぎないときは何も出さない。
  // 長い本文は入力欄が伸びて下が見えにくいため、置く側は入力欄より上に置く。
  // id: 入力欄と結び付けるための ID(入力欄には tooLongInput で付ける)
  let { body, id }: { body: string; id: string } = $props();
  const tooLong = $derived(isTooLong(body));
</script>

<!-- すぐ読む囲み(LiveRegion)には、決まった文だけを入れる。文字数も入れると、打つたびに知らせ全体を読み直すため。
     文字数は囲みの外に続け、入力欄の説明(id)には両方を含める。文字数は、見せる形(「/」で区切る)と読み上げる文を分ける。
     長すぎないときは、大きさのないまま並びの外に置く(LiveRegion と同じ。書く欄・カードの中に間を空けない) -->
<div class={["text-sm text-error", tooLong ? "flex gap-1.5" : "absolute"]} {id}>
  {#if tooLong}<WarningIcon />{/if}<span>
    <LiveRegion shown={tooLong} urgent class="inline">
      メモが長すぎます
    </LiveRegion>{#if tooLong}<span aria-hidden="true">
        （{lengthLabel(body)}）。
      </span><span class="sr-only">（{spokenLengthLabel(body)}）。</span>{/if}
  </span>
</div>
