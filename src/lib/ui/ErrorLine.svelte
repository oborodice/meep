<script lang="ts">
  import type { Snippet } from "svelte";
  import WarningIcon from "./WarningIcon.svelte";

  // 赤の知らせ1つ分(印と文を横に並べる)。いくつも並べるときは、li にして ul に入れる
  let { tag = "p", id, children }: { tag?: "p" | "li"; id?: string; children: Snippet } = $props();
</script>

<!-- 文に入る長いファイル名等は、空白がなくても途中で折り返す(文字が大きいとき・狭い画面で、はみ出してページが横に動かないように) -->
<svelte:element this={tag} class="flex gap-1.5 text-sm text-error" {id}>
  <WarningIcon /><span class="wrap-anywhere">{@render children()}</span>
</svelte:element>
