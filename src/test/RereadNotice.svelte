<script lang="ts">
  import { rereadAfterDialogs } from "../lib/ui/reread.svelte";

  // rereadAfterDialogs を使う知らせ1つ。入れ直したかを、文の要素が替わったかで見る
  let { text, readAnyway = false }: { text: string | undefined; readAnyway?: boolean } = $props();

  // 文を作るときに読むが、文には出ない状態。touch で変える
  let touched = $state(0);
  export function touch(): void {
    touched++;
  }

  const reread = rereadAfterDialogs(
    () => {
      void touched;
      return text;
    },
    () => readAnyway,
  );
</script>

{#key reread.count}<p data-testid="notice">{text}</p>{/key}
