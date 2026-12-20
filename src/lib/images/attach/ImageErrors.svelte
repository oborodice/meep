<script lang="ts">
  import ErrorLine from "../../ui/ErrorLine.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";

  // 付けられなかった画像の知らせ(読めない・大きすぎる・上限の枚数。Attachments の errors)。書く欄とカードで使う
  let { errors }: { errors: readonly string[] } = $props();
</script>

<LiveRegion shown={errors.length > 0} urgent>
  <ul>
    {#each errors as message, i (i)}
      <ErrorLine tag="li">{message}</ErrorLine>
    {/each}
  </ul>
</LiveRegion>
