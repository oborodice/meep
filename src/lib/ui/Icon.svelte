<script lang="ts" module>
  import type { Component } from "svelte";
  import type { ClassValue } from "svelte/elements";

  // アイコンの絵。@lucide/svelte/icons/<名前> から1つずつ読み込んだもの
  export type IconDrawing = Component<{ class?: ClassValue }>;
</script>

<script lang="ts">
  // アイコン。絵(icon)に、大きさを付けて出す。
  // 大きさは置く場所で2つにそろえる: md(20px)は上の列・書く欄・カードの下の列・大きく見る画面・画面の下の知らせの「×」、sm(16px)はカードの右上・本文の下・画像のサムネイルのボタン・サイドバーの行。
  // 線の太さは全て2にする(前は1.5と2が混ざり、同じ列に並べると太さが違って見えた)。
  // 色は文字の色(currentColor)。読み上げでは読まない(名前はボタンの側に付ける)。
  // 太さ・色・読み上げは Lucide の既定のままで、版を上げて変わったら Icon のテストが落ちる
  let {
    icon: Drawing,
    size,
    class: className,
  }: { icon: IconDrawing; size: "sm" | "md"; class?: ClassValue } = $props();
</script>

<Drawing class={[size === "md" ? "size-5" : "size-4", className]} />
