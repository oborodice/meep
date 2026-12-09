<script lang="ts">
  // 付けられなかった画像の知らせ(読めない・大きすぎる・上限の枚数。Attachments の errors)。書く欄とカードで使う
  let { errors }: { errors: readonly string[] } = $props();
</script>

{#if errors.length > 0}
  <ul class="text-sm text-error" role="alert">
    {#each errors as message, i (i)}
      <li>{message}</li>
    {/each}
  </ul>
{/if}
