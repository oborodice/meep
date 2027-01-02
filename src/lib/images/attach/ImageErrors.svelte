<script lang="ts">
  import ErrorLine from "../../ui/ErrorLine.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import { rereadWhenReadable } from "../../ui/reread.svelte";

  // 付けられなかった画像と、上限の枚数の知らせ(Attachments の errors)。書く欄とカードで使う
  let { errors }: { errors: readonly string[] } = $props();

  let region = $state<HTMLElement>();
  const reread = rereadWhenReadable(
    () => (errors.length > 0 ? errors.join("\n") : undefined),
    () => region,
  );
</script>

<LiveRegion shown={errors.length > 0} urgent bind:element={region}>
  <!-- モーダルの dialog の後ろ・止めた所で変わった文は、読めるようになったときに入れ直して読ませる(reread.svelte.ts) -->
  {#key reread.count}
    <!-- role="list" は、Safari の VoiceOver に並びと伝えるため(行頭の印を消した並びは、付けないと、並びとして読まない) -->
    <ul role="list">
      {#each errors as message, i (i)}
        <ErrorLine tag="li">{message}</ErrorLine>
      {/each}
    </ul>
  {/key}
</LiveRegion>
