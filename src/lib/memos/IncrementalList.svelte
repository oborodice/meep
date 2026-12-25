<script module lang="ts">
  // 最初に出す件数と、1回に足す件数(仮の値。実機で重さを見て決め直す)
  export const STEP = 50;
</script>

<script lang="ts" generics="T extends { id: string }">
  import type { Snippet } from "svelte";
  import { observeNear } from "../near";

  // 長い一覧を、少しずつ描画する(一度に全部カードにすると、件数が多いときに開くのが重くなるおそれがあるため。どれだけ重くなるかは測っていない)。
  // 最初は STEP 件だけ出し、一覧の下に置いた印が画面に近づいたら、次の STEP 件を足す。
  // データは全部手元にあり、絞るのは描画だけ(読み込み・同期は変わらない)。画面ごとに作られ、画面を移ると最初の件数に戻る。
  // items: 並べるもの(並べる順)。item: 1件の出し方
  let { items, item }: { items: readonly T[]; item: Snippet<[T]> } = $props();

  // 出している件数。並べるものが変わっても(書いた・受け取った)、そのまま
  let shown = $state(STEP);

  // 一覧の下の印を見張る。印が画面の下の端から1画面分の所まで来たら、次を足す。
  // 足すたびに見張り直す(始めた時点で印がまだ近ければ、続けて足す)
  function watch(element: Element) {
    void shown;
    return observeNear(element, "0px 0px 100% 0px", () => (shown += STEP));
  }
</script>

<!-- 行は、プログラムからだけ選べる(Tab ではたどらない)。スマホで、キーボードを出さずにカードを選ぶため(追加したカード・「完了」を押したカード・
     消えたカードの隣等。card-list-focus.ts)。書いていたカードがほかで消されたときは、打ち続けたキーで隣のメモを書き換えないよう、PC でも行を選ぶ。
     キーボードで来たときの外側の線が、カードの角に沿うよう、行の角もカードと同じに丸める -->
<ul class="space-y-2">
  {#each items.slice(0, shown) as entry (entry.id)}
    <li class="rounded-box" tabindex="-1">{@render item(entry)}</li>
  {/each}
</ul>
{#if items.length > shown}
  <div {@attach watch}></div>
{/if}
