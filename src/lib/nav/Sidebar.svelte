<script lang="ts">
  import { route } from "./route.svelte";
  import { NAMES, type Route } from "./routes";

  // 画面を選んだ後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let { onnavigate }: { onnavigate: () => void } = $props();

  // リンクのままにし、新しいタブで開く等(修飾キー付き・左以外のボタン)はブラウザに任せる
  function go(e: MouseEvent, to: Route) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    route.go(to);
    onnavigate();
  }
</script>

{#snippet item(to: Route)}
  <li>
    <a
      href={route.path(to)}
      class={{ "menu-active": route.current === to }}
      aria-current={route.current === to ? "page" : undefined}
      onclick={(e) => go(e, to)}
    >
      {NAMES[to]}
    </a>
  </li>
{/snippet}

<!-- 並びは、上から「すべてのメモ → 各カテゴリ(後で足す) → ゴミ箱」。ゴミ箱は画面の下に固定せず、続けて並べる -->
<nav aria-label="メモの一覧" class="min-h-full w-60 bg-base-200 p-2">
  <ul class="menu w-full">
    {@render item("all")}
    {@render item("trash")}
  </ul>
</nav>
