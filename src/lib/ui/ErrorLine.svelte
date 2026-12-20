<script lang="ts">
  import type { Snippet } from "svelte";
  import WarningIcon from "./WarningIcon.svelte";

  // 赤の知らせ1つ分(印と文を横に並べる)。いくつも並べるときは、li にして ul に入れる
  let { tag = "p", id, children }: { tag?: "p" | "li"; id?: string; children: Snippet } = $props();
</script>

<svelte:element this={tag} class="flex gap-1.5 text-sm text-error" {id}>
  <WarningIcon /><span>{@render children()}</span>
</svelte:element>
