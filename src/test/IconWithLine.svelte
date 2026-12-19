<script lang="ts">
  import Icon from "../lib/ui/Icon.svelte";

  // Icon のテストで使う。アプリと同じく、絵の線を部品の中に書いて渡す
  // (テスト用に作った線(createRawSnippet)は、SVG ではなく HTML の要素になり、本物と違うため)
  let { size, class: className }: { size: "sm" | "md"; class?: string } = $props();
</script>

<Icon {size} class={className}><path d="M12 5v14" /></Icon>
