<script lang="ts">
  import WarningIcon from "../../ui/WarningIcon.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";

  // 付けられなかった画像の知らせ(読めない・大きすぎる・上限の枚数。Attachments の errors)。書く欄とカードで使う
  let { errors }: { errors: readonly string[] } = $props();
</script>

<LiveRegion shown={errors.length > 0} urgent>
  <ul class="text-sm text-error">
    {#each errors as message, i (i)}
      <li class="flex gap-1.5">
        <WarningIcon /><span>{message}</span>
      </li>
    {/each}
  </ul>
</LiveRegion>
