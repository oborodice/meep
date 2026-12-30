<script lang="ts">
  import { rereadWhenReadable } from "../lib/ui/reread.svelte";

  // rereadWhenReadable を使う知らせ1つ。入れ直したかを、文の要素が替わったかで見る
  // region: 囲みの代わりにする要素
  let {
    text,
    readAnyway = false,
    region,
  }: { text: string | undefined; readAnyway?: boolean; region?: Element } = $props();

  // 文を作るときに読むが、文には出ない状態。touch で変える
  let touched = $state(0);
  export function touch(): void {
    touched++;
  }

  const reread = rereadWhenReadable(
    () => {
      void touched;
      return text;
    },
    () => region,
    () => readAnyway,
  );
</script>

{#key reread.count}<p data-testid="notice">{text}</p>{/key}
