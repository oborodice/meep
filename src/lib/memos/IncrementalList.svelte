<script module lang="ts">
  // 最初に出す件数と、1回に足す件数(仮の値。実機で重さを見て決め直す)
  export const STEP = 50;
</script>

<script lang="ts" generics="T extends { id: string }">
  import type { Snippet } from "svelte";

  // 長い一覧を、少しずつ描画する(一度に全部カードにすると、件数が多いときに開くのが重くなるおそれがあるため。どれだけ重くなるかは測っていない)。
  // 最初は STEP 件だけ出し、一覧の下に置いた印が画面に近づいたら、次の STEP 件を足す。
  // データは全部手元にあり、絞るのは描画だけ(読み込み・同期は変わらない)。画面ごとに作られ、画面を移ると最初の件数に戻る。
  // items: 並べるもの(並べる順)。item: 1件の出し方
  let { items, item }: { items: readonly T[]; item: Snippet<[T]> } = $props();

  // 出している件数。並べるものが変わっても(書いた・受け取った)、そのまま
  let shown = $state(STEP);

  // 一覧の下の印を見張る。印が画面の下の端から1画面分の所まで来たら、次を足す。
  // 足すたびに見張り直す(見張りは、始めたときにも今の状態を知らせるため、足しても印がまだ近ければ、続けて足す)
  function watch(element: Element) {
    void shown;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) shown += STEP;
      },
      // 見る範囲は、このページの画面(root: document)。指定しないと一番外側の画面になり、iframe の中(ブラウザのテスト等)では、
      // iframe の外へ広げた分が iframe の端で切られ、先に足す働きが効かない(アプリでは、どちらも同じ画面)
      { root: document, rootMargin: "0px 0px 100% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }
</script>

<ul class="space-y-2">
  {#each items.slice(0, shown) as entry (entry.id)}
    <li>{@render item(entry)}</li>
  {/each}
</ul>
<!-- 続きがあるときだけ置く -->
{#if items.length > shown}
  <div {@attach watch}></div>
{/if}
