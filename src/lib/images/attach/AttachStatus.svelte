<script module lang="ts">
  export const attachedMessage = (count: number) => `画像を${count}枚添付しました。`;
</script>

<script lang="ts">
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import type { Attachments } from "./attachments.svelte";
  import { ShownFor } from "../../shown-for.svelte";

  // 画像を添付していること・添付した枚数の読み上げ。添付していることは、回る印で見せるため、文字は読み上げにだけ伝える。印は画像の枠に出し、枠を空けられないカードでは「画像を添付」の横に出す(MemoCard.svelte)。
  // ボタンとは分けて、いつも置いておく(カードでは、選んでいない間はボタンがなく、縮め始めると一緒に出るため。
  // 囲みごと出すと、読まれないことがある。LiveRegion.svelte)。
  // 終えたら、付けられた枚数を伝える(読み上げでは、サムネイルが出たことに気付けないため)。1枚も付けられなければ、何も伝えない。付けられなかった画像は、ImageErrors が伝える。
  // 終えた知らせは、同期の結果と同じ時間で消す(残すと、後で見て回ったときに、カードの下で古い知らせを読むため)
  let { attachments }: { attachments: Attachments } = $props();

  let wasAttaching = false;
  // 伝える枚数。終えたときに取っておく(書く欄が、ほかの書きかけに替わっても、出している文を変えないように)
  let added = $state(0);
  let region = $state<HTMLElement>();
  const done = new ShownFor();
  $effect(() => {
    const attaching = attachments.attaching;
    if (attaching === wasAttaching) return;
    wasAttaching = attaching;
    if (attaching) done.hide();
    else if (attachments.added > 0) {
      added = attachments.added;
      done.showWhenReadable(region);
    }
  });
  $effect(() => () => done.hide());
</script>

<LiveRegion shown={attachments.attaching || done.shown} class="sr-only" bind:element={region}>
  {attachments.attaching ? "画像を添付しています…" : attachedMessage(added)}
</LiveRegion>
