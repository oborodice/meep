<script lang="ts">
  import { formatMemoTime } from "./memo-time";

  // メモを作った日時と、最後に変えた日時。作ってから一度も変えていなければ、作成だけ出す。
  // 更新は、本文のほか、画像の付け外し・カテゴリの移動・ゴミ箱から戻すでも変わる(メモの updatedAt)
  // class: 置く場所に合わせて足すクラス(カードでは右下に寄せる)
  let {
    createdAt,
    updatedAt,
    class: className = "",
  }: { createdAt: number; updatedAt: number; class?: string } = $props();
</script>

<!-- 日時は <time> で囲み、機械が読める書き方(世界協定時の ISO 8601)も持たせる -->
{#snippet time(at: number)}<time datetime={new Date(at).toISOString()}>{formatMemoTime(at)}</time
  >{/snippet}

<!-- 本文より目立たないよう、一番小さい文字(12px。サイドバーのカテゴリの数と同じ)にする -->
<p class={["text-xs text-base-content/70", className]}>
  作成 {@render time(createdAt)}
  {#if updatedAt !== createdAt}
    · 更新 {@render time(updatedAt)}
  {/if}
</p>
