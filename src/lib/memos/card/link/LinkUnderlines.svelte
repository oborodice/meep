<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue } from "svelte/elements";
  import { keepKeys, type KeyedLine } from "./keyed-lines";
  import { linesToLastLink, splitByLinks } from "./link";
  import { followTextLayout } from "./text-position";

  // 中に入れた入力欄(textarea)の本文の URL に下線を引く(どこがリンクかが、カーソルを置く前から分かるように)。
  // 入力欄は、中の文字の一部だけに線を引けない。そのため、同じ文字を同じ並びで写した層を入力欄の上に重ね、
  // 文字は透明にして、URL の所だけに線を引く(層は押しても素通りし、入力欄に届く。呼ぶ側は入力欄を入れるだけ)。
  // 写すのは最後の URL のある行までにし、1行を1つのブロックにする。打つたびに、変わった行だけが並べ直されるように
  // (全体を1つの文字列で写すと、1文字打つたびに全ての行が並べ直され、行の多い本文で遅くなる)。
  // body: 本文。打っている間は、本文が届くのを待たず、入力欄の今の文字を写す(長すぎて保存しない本文もずれないように)。
  // class: 入力欄と層を包む囲みに付ける(下の端を薄くする等を、線にも効かせるため)
  let {
    body,
    class: className,
    children,
  }: { body: string; class?: ClassValue; children: Snippet } = $props();

  let text = $derived(body);
  // 前に写した行。画面の表示には使わず、key を引き継ぐためだけに覚える
  let copied: KeyedLine[] = [];
  const lines = $derived.by(() => (copied = keepKeys(copied, linesToLastLink(text))));
  // 写した行の囲み
  let copy: HTMLElement;

  // 入力欄と同じ文字の並びにし、打った文字と、中の送り(スクロール)についていく
  function follow(layer: HTMLElement) {
    const input = layer.parentElement!.querySelector("textarea")!;
    const stopFollowing = followTextLayout(input, layer);
    const typed = () => (text = input.value);
    // 写した最後の行が見えなくなる所まで送れるよう、写した行の囲みを、いつも層より送った分だけ高くする
    // (そのための要素を層に置くと、隠していても、打っている間にページが動くことがある)。
    // 層の高さ(100%)に足すのは、fitHeight が高さを測る間だけ層が本文の分だけ高くなるため。px で決めた高さでは
    // 足りなくなり、層の送りだけが戻されて、入力欄を次に送るまで線がずれたまま残る。
    // 行をずらして済ませないのは、カードの並びが変わると、入力欄の送りが知らせなしに頭に戻り、線だけがずれたまま残るため
    // (層の送りなら、一緒に戻る)
    const scrolled = () => {
      copy.style.minHeight = `calc(100% + ${input.scrollTop}px)`;
      layer.scrollTop = input.scrollTop;
    };
    input.addEventListener("input", typed);
    input.addEventListener("scroll", scrolled);
    return () => {
      input.removeEventListener("input", typed);
      input.removeEventListener("scroll", scrolled);
      stopFollowing();
    };
  }
</script>

<!-- 入力欄の背景は透かす(選んだ入力欄は、daisyUI の設定(isolation)で層より上に描かれ、背景で線を隠すため)。
     重ねる順は、この中で閉じる(ハイコントラストの表示で手前に出す線が、本文に重ねる「リンクを開く」より手前に出ないように) -->
<div class={["relative isolate [&>textarea]:bg-transparent", className]}>
  <!-- 線の色は、入力欄の文字の色(「リンクを開く」と同じく、色は変えず線だけ)。
       ハイコントラストの表示では、ブラウザが透明な文字も決まった色に替え、写した文字が入力欄の文字に重なって出るため、
       層の色は替えさせず、線だけを入力欄の文字と同じ決まった色(CanvasText)にする。
       また、そこでは選んだ入力欄の文字の裏にブラウザが背景を敷き、透かしていても線を隠すため、層を入力欄より手前に描く -->
  <div
    class="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap text-transparent wrap-break-word forced-colors:z-1 forced-colors:forced-color-adjust-none"
    aria-hidden="true"
    {@attach follow}
  >
    <!-- <br> は、空の行にも1行分の高さを取るため(文字のある行の高さは変わらない)。
         overflow-anchor: 見えている行をブラウザが目印にして、行の折り返しや数が変わるたびにページを動かさないように。
         囲む層には付けない(目印がなくなると、欄より下の部品が目印になり、幅が変わったときに見ている所が大きく動くため) -->
    <div class="[overflow-anchor:none]" bind:this={copy}>
      {#each lines as line (line.key)}
        <div>
          {#each splitByLinks(line.text) as part, j (j)}
            {#if part.link}
              <span class="underline decoration-base-content forced-colors:decoration-[CanvasText]">
                {part.text}
              </span>
            {:else}
              {part.text}
            {/if}
          {/each}<br />
        </div>
      {/each}
    </div>
  </div>
  {@render children()}
</div>
