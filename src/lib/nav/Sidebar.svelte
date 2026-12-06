<script lang="ts">
  import AddCategory from "../categories/AddCategory.svelte";
  import { categories } from "../categories/categories.svelte";
  import { route } from "./route.svelte";
  import { ALL, categoryRoute, NAMES, TRASH, type Route } from "./routes";

  // 画面を選んだ後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let { onnavigate }: { onnavigate: () => void } = $props();

  // 新しいカテゴリの名前を入力しているか
  let adding = $state(false);

  // リンクのままにし、新しいタブで開く等(修飾キー付き・左以外のボタン)はブラウザに任せる
  function go(e: MouseEvent, to: Route) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    route.go(to);
    onnavigate();
  }
</script>

<!-- 長い名前は1行で切って「…」にし、マウスを乗せると全体を出す(title)。スマホでは、開いた画面の見出しで全体が見える -->
{#snippet item(to: Route, name: string, spaced = false)}
  <li class={{ "mt-2": spaced }}>
    <a
      href={route.path(to)}
      class={{ "menu-active": route.is(to) }}
      aria-current={route.is(to) ? "page" : undefined}
      title={name}
      onclick={(e) => go(e, to)}
    >
      <span class="truncate">{name}</span>
    </a>
  </li>
{/snippet}

<!-- 並びは、上から「すべてのメモ → 各カテゴリ → カテゴリを足す → ゴミ箱」。ゴミ箱は画面の下に固定せず、続けて並べる。
     カテゴリを足す行は、足したカテゴリが出る並びの一番下に置き、文字を薄く小さくして、カテゴリの1つに見えないようにする。
     行の高さはほかの行にそろえる(スマホで押しやすいように)。
     押すと、同じ場所が名前の入力欄に変わる -->
<nav aria-label="メモの一覧" class="min-h-full w-60 bg-base-200 p-2">
  <ul class="menu w-full">
    {@render item(ALL, NAMES.all)}
    {#each categories.list as { id, name } (id)}
      {@render item(categoryRoute(id), name)}
    {/each}
    <li>
      {#if adding}
        <AddCategory onclose={() => (adding = false)} {onnavigate} />
      {:else}
        <button
          type="button"
          class="text-xs leading-5 text-base-content/60"
          onclick={() => (adding = true)}
        >
          <svg
            class="size-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          カテゴリを追加
        </button>
      {/if}
    </li>
    {@render item(TRASH, NAMES.trash, true)}
  </ul>
</nav>
