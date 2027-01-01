<script lang="ts">
  import type { ClassValue } from "svelte/elements";
  import { formatMemoTime } from "./memo-time";

  // メモを作った日時と、最後に変えた日時。作ってから一度も変えていなければ、作成だけ出す。
  // 更新は、本文と画像の付け外しで変わる(メモの updatedAt。ゴミ箱に入れる・戻すでは変わらない)
  // class: 置く場所に合わせて足すクラス(カードでは右下に寄せる)
  let {
    createdAt,
    updatedAt,
    class: className,
  }: { createdAt: number; updatedAt: number; class?: ClassValue } = $props();
</script>

<!-- 日時は <time> で囲み、機械が読める書き方(世界協定時の ISO 8601)も持たせる -->
{#snippet time(at: number)}
  <time datetime={new Date(at).toISOString()}>
    {formatMemoTime(at)}
  </time>
{/snippet}

<!-- 本文より目立たないよう、一番小さい文字(12px)にする。
     狭い画面(md 未満)では、作成と更新を、左の端をそろえて縦に並べる(横に並べると、スマホのカードではボタンの横に収まらず、
     次の行に回ってカードが高くなるため。2行でも 32px で、ボタンの高さを超えない)。広い画面では収まるため、1行に並べる -->
<p class={["text-xs text-base-content/70", className]}>
  作成 {@render time(createdAt)}
  {#if updatedAt !== createdAt}
    <span class="max-md:hidden">·</span>
    <span class="max-md:block">更新 {@render time(updatedAt)}</span>
  {/if}
</p>
