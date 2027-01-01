<script lang="ts">
  import type { Snippet } from "svelte";

  // ボタンの文字。busy の間は、文字の右の外に回る印を出す(押せない見た目は色が薄くなるだけで、色の違いが分かりにくい人には
  // 伝わらないため)。印は場所を取らない(ボタンが広がったり、文字が横にずれたりしないように)。
  // 印は読み上げない(待っていることは、ボタンの aria-busy で伝える)。
  // 印は、押せないボタンの薄い色にせず、いつもの文字の色にする(薄いと見えないため)。
  // inheritColor: 押せない間も薄くならない所(下線の付いた文字のボタン等)で、周りの文字と同じ色にする
  let {
    busy,
    size,
    inheritColor = false,
    children,
  }: { busy: boolean; size: "xs" | "sm"; inheritColor?: boolean; children: Snippet } = $props();
</script>

<span class="relative">
  {@render children()}{#if busy}
    <span
      class={[
        "loading loading-spinner absolute top-1/2 left-full ml-2 -translate-y-1/2",
        size === "xs" ? "loading-xs" : "loading-sm",
        !inheritColor && "text-base-content",
      ]}
      aria-hidden="true"
    ></span>
  {/if}
</span>
