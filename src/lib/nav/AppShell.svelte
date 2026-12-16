<script lang="ts">
  import type { Snippet } from "svelte";
  import { categories } from "../categories/categories.svelte";
  import { route } from "./route.svelte";
  import { NAMES } from "./routes";
  import PageTitle from "./PageTitle.svelte";
  import Sidebar from "./Sidebar.svelte";
  import { readSidebarOpen, saveSidebarOpen } from "./sidebar-open";

  // actions: 上の列の右に置くもの。children: 画面の中身
  let { actions, children }: { actions: Snippet; children: Snippet } = $props();

  // 狭い画面で、サイドバーを引き出しているか。いつも閉じて始める
  let drawerOpen = $state(false);
  // 広い画面で、サイドバーを開いておくか。端末に覚える
  let sidebarOpen = $state(readSidebarOpen());

  // 今の画面の名前。カテゴリは、その名前(読み終える前・ないカテゴリは空)
  const title = $derived.by(() => {
    const current = route.current;
    return current.kind === "category"
      ? (categories.get(current.id)?.name ?? "")
      : NAMES[current.kind];
  });

  // 上の列の高さ(名前を広げると高くなる)。サイドバー・画面の中身を、その下に合わせるため。
  // 測るまでは、1行分の高さ(3.5rem。クラスの top-14 等)を使う
  let headerHeight: number | undefined = $state();
  // 上の列の下に残る、画面の高さ
  const belowHeader = $derived(
    headerHeight === undefined ? undefined : `calc(100dvh - ${headerHeight}px)`,
  );

  function toggleSidebar() {
    sidebarOpen = !sidebarOpen;
    saveSidebarOpen(sidebarOpen);
  }
</script>

<!-- 開け閉めのボタン。狭い画面と広い画面で、どちらかだけを出す(覚える状態が違うため) -->
{#snippet menuButton(shownOn: string, open: boolean, onclick: () => void)}
  <button
    type="button"
    class={["btn btn-ghost btn-square btn-sm", shownOn]}
    aria-label="メニュー"
    title="メニュー"
    aria-expanded={open}
    {onclick}
  >
    <svg
      class="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  </button>
{/snippet}

<!-- 上の列は画面の幅いっぱいにし、スクロールしても上に残す。三本線のボタンが左の端に来て、開くサイドバーのすぐ上になるように
     (中身の幅に収めると、広い画面ではボタンが真ん中に来て、左の端に開くサイドバーと離れる) -->
<header
  class="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-line bg-base-100 px-4 py-2"
  bind:offsetHeight={headerHeight}
>
  {@render menuButton("md:hidden", drawerOpen, () => (drawerOpen = !drawerOpen))}
  {@render menuButton("hidden md:inline-flex", sidebarOpen, toggleSidebar)}
  <PageTitle {title} />
  <!-- 右に置くものは縮めない(長い名前に押されて、ボタンの文字が折れないように。縮むのは名前の方) -->
  <div class="ml-auto flex shrink-0 items-center gap-2">
    {@render actions()}
  </div>
</header>

<!-- daisyUI の drawer: 狭い画面では、画面の上に重ねて引き出す。広い画面(md: 768px 以上)では、
     開いておくなら横に並べ(md:drawer-open)、閉じたらすっかり隠す。サイドバーは上の列の下から始め、上の列を隠さない
     (狭い画面で引き出したときも、同じボタンで閉じられるように) -->
<div class={["drawer", sidebarOpen && "md:drawer-open"]}>
  <input id="sidebar" type="checkbox" class="drawer-toggle" bind:checked={drawerOpen} />
  <div class="drawer-content">
    <!-- 上の列の下の高さいっぱいまで広げ、縦に並べる(メモがないときの文言を、画面の上下の真ん中あたりに出せるように) -->
    <main
      class="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl flex-col gap-4 p-4"
      style:min-height={belowHeader}
    >
      {@render children()}
    </main>
  </div>
  <!-- 広い画面では、閉じるときに動かさず、すぐ隠す(md:transition-none)。daisyUI は、開いておく(drawer-open)のを
       やめると、狭い画面の引き出しと同じく、暗い幕を出したまま滑らせて隠すため、閉じた一瞬だけ中身が暗くなり、
       また明るくなる(光ったように見える) -->
  <div
    class="drawer-side top-14 h-[calc(100dvh-3.5rem)] md:transition-none md:*:transition-none"
    style:top={headerHeight === undefined ? undefined : `${headerHeight}px`}
    style:height={belowHeader}
  >
    <label for="sidebar" aria-label="メニューを閉じる" class="drawer-overlay"></label>
    <Sidebar onnavigate={() => (drawerOpen = false)} />
  </div>
</div>
