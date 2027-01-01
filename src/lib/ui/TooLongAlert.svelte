<script module lang="ts">
  import { isOverLimit } from "#shared/text";
  import { lengthLabel, spokenLengthLabel } from "./length-label";

  // 入力欄に付ける、知らせとの結び付け。長すぎる間は、誤りがあると印を付け、この知らせを入力欄の説明にする
  // (入力欄に戻ったときにも、読み上げで知らせが読まれるように)。id は、知らせに渡したものと同じにする
  export function tooLongInput(text: string, max: number, id: string) {
    const tooLong = isOverLimit(text, max);
    return { "aria-invalid": tooLong, "aria-describedby": tooLong ? id : undefined };
  }
</script>

<script lang="ts">
  import WarningIcon from "./WarningIcon.svelte";
  import LiveRegion from "./LiveRegion.svelte";

  // 書いた文字が上限より長いときの知らせ(長すぎるものは、サーバが受け付けないため保存・追加しない)。
  // どの入力欄でも同じ見た目にする。長すぎないときは何も出さない。
  // メモの本文は、長いと入力欄が伸びて下が見えにくいため、置く側は入力欄より上に置く。
  // message: 何が長すぎるかと、そのためにどうなっているか(文字数の前に出す文。「。」は付けない)。max: 上限の文字数。id: 入力欄と結び付けるための ID(入力欄には tooLongInput で付ける)
  let { message, text, max, id }: { message: string; text: string; max: number; id: string } =
    $props();
  const tooLong = $derived(isOverLimit(text, max));
</script>

<!-- すぐ読む囲み(LiveRegion)には、決まった文だけを入れる。文字数も入れると、打つたびに知らせ全体を読み直すため。
     文字数は囲みの外に続け、入力欄の説明(id)には両方を含める。文字数は、見せる形(「/」で区切る)と読み上げる文を分ける。
     幅が足りないときは、文字数の途中ではなく手前で折り返す(サイドバーの中でも、「53 / 50文字」を続けて読めるように)。
     文字が大きくて、文字数だけでも1行に収まらなければ、途中でも折り返す(画面の外に出ないように)。
     長すぎないときは、大きさのないまま並びの外に置く(LiveRegion と同じ。書く欄・カードの中に間を空けない) -->
<div class={["text-sm text-error", tooLong ? "flex gap-1.5" : "absolute"]} {id}>
  {#if tooLong}<WarningIcon />{/if}<span>
    <LiveRegion shown={tooLong} urgent class="inline">
      {message}
    </LiveRegion>{#if tooLong}
      <span aria-hidden="true" class="inline-block">（{lengthLabel(text, max)}）。</span><span
        class="sr-only"
      >
        （{spokenLengthLabel(text, max)}）。
      </span>
    {/if}
  </span>
</div>
