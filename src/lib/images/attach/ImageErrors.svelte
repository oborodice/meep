<script lang="ts">
  import ErrorLine from "../../ui/ErrorLine.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import { rereadWhenReadable } from "../../ui/reread.svelte";

  // 付けられなかった画像・端末に保存できていない画像と、上限の枚数の知らせ(Attachments の errors)。書く欄とカードで使う
  let { errors }: { errors: readonly string[] } = $props();

  // 前の知らせが増えた・消えたときに、変わらない知らせを作り直して、また読ませないよう、文で見分ける。同じ文は、何度目かで分ける
  const lines = $derived(
    errors.map((message, i) => {
      const before = errors.slice(0, i).filter((other) => other === message).length;
      return { message, key: `${before} ${message}` };
    }),
  );

  let region = $state<HTMLElement>();
  const reread = rereadWhenReadable(
    () => (errors.length > 0 ? errors.join("\n") : undefined),
    () => region,
  );
</script>

<LiveRegion shown={errors.length > 0} urgent bind:element={region}>
  <!-- モーダルの dialog の後ろ・止めた所で変わった文は、読めるようになったときに入れ直して読ませる(reread.svelte.ts) -->
  {#key reread.count}
    <ul>
      {#each lines as { message, key } (key)}
        <ErrorLine tag="li">{message}</ErrorLine>
      {/each}
    </ul>
  {/key}
</LiveRegion>
