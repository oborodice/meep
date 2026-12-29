<script lang="ts">
  import ErrorLine from "../../ui/ErrorLine.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import { rereadAfterDialogs } from "../../ui/reread.svelte";

  // 付けられなかった画像の知らせ(読めない・大きすぎる・上限の枚数。Attachments の errors)。書く欄とカードで使う
  let { errors }: { errors: readonly string[] } = $props();

  const reread = rereadAfterDialogs(() => (errors.length > 0 ? errors.join("\n") : undefined));
</script>

<LiveRegion shown={errors.length > 0} urgent>
  <!-- モーダルの dialog の後ろで変わった文は、閉じたときに入れ直して読ませる(reread.svelte.ts) -->
  {#key reread.count}
    <ul>
      {#each errors as message, i (i)}
        <ErrorLine tag="li">{message}</ErrorLine>
      {/each}
    </ul>
  {/key}
</LiveRegion>
