<script lang="ts" module>
  // 「×」(閉じる・削除・外す)の線。カード・大きく見る画面・画像のサムネイルで同じ形を使う
  export const CROSS = "M18 6 6 18M6 6l12 12";
  // ゴミ箱(ふたと本体)の線。カテゴリの削除と、ゴミ箱のカードの「復元」「完全削除」(この上に矢印・×を重ねる)で同じ形を使う
  export const TRASH_BIN = "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue } from "svelte/elements";

  // アイコンの外枠。絵の線(path)は children で渡す。
  // 大きさは置く場所で2つにそろえる: md(20px)は上の列・書く欄・大きく見る画面、sm(16px)はカード・画像のサムネイル・サイドバーの行。
  // 線の太さは全て2にする(前は1.5と2が混ざり、同じ列に並べると太さが違って見えた)。
  // 色は文字の色(currentColor)。読み上げでは読まない(名前はボタンの側に付ける)
  let {
    size,
    class: className,
    children,
  }: { size: "sm" | "md"; class?: ClassValue; children: Snippet } = $props();
</script>

<svg
  class={[size === "md" ? "size-5" : "size-4", className]}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {@render children()}
</svg>
