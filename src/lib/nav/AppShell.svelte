<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import { APP_NAME } from "#shared/app";
  import LiveRegion from "../ui/LiveRegion.svelte";
  import { MediaQuery } from "svelte/reactivity";
  import IconButton from "../ui/IconButton.svelte";
  import { categories } from "../categories/categories.svelte";
  import { route } from "./route.svelte";
  import { NAMES, pathOf } from "./routes";
  import PageTitle from "./PageTitle.svelte";
  import Sidebar from "./Sidebar.svelte";
  import { focusWhenVisible } from "../focus/focus-when-visible";
  import { readSidebarOpen, saveSidebarOpen } from "./sidebar-open";
  import { syncStatus } from "../sync/sync-status.svelte";
  import { reserveTop } from "../focus/scroll-padding";
  import { ShownFor } from "../shown-for.svelte";
  import { contentStart, focusFirst } from "../focus/lost-focus";
  import { MOVED_MESSAGE, takeMoved } from "../categories/deleted-elsewhere";

  // actions: 上の列の右に置くもの。children: 画面の中身。
  // notices: 画面の下に重ねて出す知らせ。中身の外に置く(引き出している間に中身を止めても、読み上げられるように)。
  // 知らせがサイドバーの裏に隠れているか(狭い画面で引き出している間)を渡す(知らせの側で、ボタンを Tab で選べなくする)
  let {
    actions,
    children,
    notices,
  }: { actions: Snippet; children: Snippet; notices?: Snippet<[actionsCovered: boolean]> } =
    $props();

  // 三本線(開け閉めのボタンの絵)
  const MENU = "M4 6h16M4 12h16M4 18h16";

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

  // タブの題は「今の画面の名前 - アプリ名」(タブが並んだとき・履歴で、どの画面か分かるように。
  // 狭いタブで後ろが切れても、画面の名前が残るよう前に置く)。名前がまだないカテゴリはアプリ名だけ。
  // 消えたら(サインアウトしてサインイン画面になる等)、アプリ名だけに戻す
  $effect(() => {
    document.title = title ? `${title} - ${APP_NAME}` : APP_NAME;
    return () => (document.title = APP_NAME);
  });

  // 画面を移ったら、その画面の名前を読み上げる(見えない人にも、移ったと分かるように)。選んでいる場所は動かさない。
  // 開いたときは読まない(移ったのではないため)。同じ画面のまま名前が変わったとき(カテゴリの名前の変更)も読まない。
  // 読んだ名前は、同期の結果と同じ時間で消す(残すと、上の列を見て回ったときに名前を2度読み、名前を変えた後は古い名前を読むため)。
  // 消す予定は、移った所で取り直す(同じ画面のまま変わったときに取りやめると、消えずに残るため)。
  // 見ていたカテゴリがほかで消されて移ったときは、名前の代わりに訳を読む(勝手に移ったため。画面の名前も文に含む)
  // 操作の結果の知らせ(Announcer.svelte)とは別の囲みで読む。開いているカテゴリを消すと、「カテゴリを削除しました。」と
  // 画面の名前を同時に知らせ、1つの囲みでは、後の文に替わって片方しか読まれないため
  let announced = $state("");
  const announcement = new ShownFor();
  let shownPath = pathOf(route.current);
  $effect(() => {
    const path = pathOf(route.current);
    if (path === shownPath) return;
    shownPath = path;
    announced = takeMoved() ? MOVED_MESSAGE : title;
    announcement.show();
  });
  $effect(() => () => announcement.hide());

  // 上の列の高さ(名前を広げると高くなる)。サイドバー・画面の中身を、その下に合わせるため。
  // 測るまでは、1行分の高さ(3.5rem。クラスの top-14 等)を使う
  let headerHeight: number | undefined = $state();
  // 上の列の高さを、ページの上で隠れる高さにする(選んだ所を、上の列の裏に止めないように。scroll-padding.ts)
  $effect(() => {
    if (headerHeight !== undefined) return reserveTop(headerHeight);
  });
  // 上の列の下に残る、画面の高さ
  const belowHeader = $derived(
    headerHeight === undefined ? undefined : `calc(100dvh - ${headerHeight}px)`,
  );

  // 狭い画面と広い画面の境目(Tailwind の md と同じ 768px)。窓の幅や画面の向きを変えて境目をまたいだ瞬間だけ、
  // サイドバーまわりの動きを止める(crossing)。止めないと、狭い画面になるときは一瞬画面が暗くなってサイドバーが滑って消え、
  // 広い画面になるときはサイドバーが滑って出る。利用者が開け閉めしたのではないのに、勝手に動くため。
  // 動きが始まるのは、印を付けた次の描画なので、2回描画した後に外す。
  // 外す前にまたいだら(すぐに向きを戻した等)、前の外す予定は取りやめ、またいだ所から数え直す(早く外れて動かないように)
  const wide = new MediaQuery("min-width: 768px");
  let crossing = $state(false);
  let wasWide = wide.current;
  $effect(() => {
    if (wide.current === wasWide) return;
    wasWide = wide.current;
    crossing = true;
    // 広い画面では引き出しを使わない。開いたままにすると、狭い画面に戻したときに勝手に引き出され、中身も操作できなくなる。
    // 閉じたときに三本線のボタンへ戻す決まり(下)は、広い画面では隠れたボタンを選ぶことになるため、動かさない
    if (wide.current) drawerOpen = wasDrawerOpen = false;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => (crossing = false));
    });
    return () => cancelAnimationFrame(frame);
  });

  // 三本線のボタン・サイドバーの中で選んでいた所が隠れて選択が外れたら、ページの頭に落とさず、見えている三本線のボタンを選ぶ。
  // 境目をまたいで、片方の三本線のボタン・閉じたサイドバーの中が隠れたとき。サイドバーから開いた確かめの画面を、
  // またいだ後に閉じ、開いたボタンが隠れていて戻れなかったときも
  let wideMenu = $state<HTMLButtonElement>();
  function focusMenuIfHidden(e: FocusEvent) {
    if (e.relatedTarget !== null) return;
    // checkVisibility のない古い Safari(17.4 より前)では、見えているとみなし、何もしない
    const target = e.target as Element;
    if (!target.checkVisibility || target.checkVisibility({ visibilityProperty: true })) return;
    (wide.current ? wideMenu : narrowMenu)?.focus();
  }

  // 狭い画面で引き出したサイドバーを、キーボード・読み上げでも使えるようにする。
  // 開いたら、選んでいる場所をサイドバーの中(今の画面の項目。なければ最初の項目)に移す。
  // 閉じたら(三本線・外を押す・Esc・画面を選ぶ)、三本線のボタンに戻す(見えなくなったサイドバーの中に残さない)。
  // ほかの所を選んでいたとき(閉じた後に、移った画面で書き始めた等)は、そのままにする。
  // 引き出しは、押してから少し待って見えるようになる(daisyUI。見えない間は選べない)ため、見えてから選ぶ
  let drawerSide: HTMLElement;
  // 引き出しの仕組みの、見えないチェックボックス。外(暗い所)を押して閉じると、ここが選ばれる
  let drawerToggle: HTMLInputElement;
  let narrowMenu = $state<HTMLButtonElement>();
  let wasDrawerOpen = false;
  // サイドバーの今の画面の項目(なければ最初の項目)
  function currentLink(): HTMLElement | undefined {
    const links = [...drawerSide.querySelectorAll<HTMLElement>("nav a")];
    return links.find((link) => link.ariaCurrent === "page") ?? links[0];
  }
  $effect(() => {
    if (drawerOpen === wasDrawerOpen) return;
    wasDrawerOpen = drawerOpen;
    if (drawerOpen) {
      const target = currentLink();
      // 閉じたら、選び直すのをやめる(この処理が、閉じたときにもう一度動く前に、やめる関数を呼ぶ)
      return target && focusWhenVisible(target);
    } else if (
      drawerSide.contains(document.activeElement) ||
      document.activeElement === drawerToggle ||
      document.activeElement === document.body
    ) {
      narrowMenu?.focus();
    }
  });

  // 画面が古くなると、サイドバーのカテゴリのボタンを止める(Sidebar.svelte)。引き出している間にそこを選んでいたら、
  // 今の画面の項目を選ぶ(止めたボタンからは選択がページの頭に落ちる。ふだんは同期の知らせの更新ボタンを選ぶ(SyncStatus.svelte)が、
  // 引き出している間は、知らせはサイドバーの裏に隠れるため(Notices.svelte))
  $effect(() => {
    if (!syncStatus.outdated || !drawerOpen || wide.current) return;
    const active = document.activeElement;
    if (drawerSide.contains(active) && active?.closest("[inert]")) currentLink()?.focus();
  });

  // 引き出している間は、Esc で閉じる。確かめの画面(dialog)の Esc・名前の入力欄の Esc(やめる)・変換中の Esc・
  // 開いているメニュー(popover。上の列の設定等)の Esc は、そちらに任せ、閉じない(手前の1つだけを閉じるように)
  function closeOnEscape(e: KeyboardEvent) {
    if (!drawerOpen || e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
    if (e.target instanceof Element && e.target.closest("dialog")) return;
    if (document.querySelector(":popover-open")) return;
    drawerOpen = false;
  }

  // 「メモへ移動」: 広い画面では、サイドバーが中身より先にあり、キーボードでは全ての行をたどってから中身に着くため、飛ばせるようにする。
  // 中身の最初の入力欄か空の文言を選ぶ(どれもなければ見出し。lost-focus.ts)。
  // 中身そのもの(main)は選べるようにしない。余白を押したときにも選ばれ、ページの頭に落ちたら選び直す決まりが効かなくなるため。
  // #main へは飛ばない(URL が変わり、履歴が増えるため)。狭い画面で引き出している間は、閉じてから選ぶ(後ろの中身は止めているため)
  async function skipToMemos(e: MouseEvent) {
    e.preventDefault();
    drawerOpen = false;
    await tick();
    focusFirst(contentStart());
  }

  function toggleSidebar() {
    sidebarOpen = !sidebarOpen;
    saveSidebarOpen(sidebarOpen);
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<!-- 上の列は画面の幅いっぱいにし、スクロールしても上に残す。三本線のボタンが左の端に来て、開くサイドバーのすぐ上になるように
     (中身の幅に収めると、広い画面ではボタンが真ん中に来て、左の端に開くサイドバーと離れる) -->
<header
  class="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-line bg-base-100 px-4 py-2"
  bind:offsetHeight={headerHeight}
>
  <!-- Tab で最初に選ぶ所。選んでいる間だけ、上の列のすぐ下(サイドバーの最初の行の上)に重ねて出す(並びをずらさないように。
       上の列の中に出すと、画面の名前が半端に隠れたため)。選んでいない間は、読み上げにだけ出す -->
  <a
    href="#main"
    class="btn btn-sm absolute top-full left-4 z-10 mt-4 shadow-sm not-focus:sr-only"
    onclick={skipToMemos}
  >
    メモへ移動
  </a>
  <!-- 開け閉めのボタン。狭い画面と広い画面で、どちらかだけを出す(覚える状態が違うため) -->
  <IconButton
    label="メニュー"
    size="md"
    class="md:hidden"
    aria-expanded={drawerOpen}
    onclick={() => (drawerOpen = !drawerOpen)}
    bind:element={narrowMenu}
    onfocusout={focusMenuIfHidden}
  >
    <path d={MENU} />
  </IconButton>
  <IconButton
    label="メニュー"
    size="md"
    class="hidden md:inline-flex"
    aria-expanded={sidebarOpen}
    onclick={toggleSidebar}
    bind:element={wideMenu}
    onfocusout={focusMenuIfHidden}
  >
    <path d={MENU} />
  </IconButton>
  <PageTitle {title} />
  <LiveRegion shown={announcement.shown} class="sr-only">{announced}</LiveRegion>
  <!-- 右に置くものは縮めない(長い名前に押されて、ボタンの文字が折れないように。縮むのは名前の方) -->
  <div class="ml-auto flex shrink-0 items-center gap-2">
    {@render actions()}
  </div>
</header>

<!-- daisyUI の drawer: 狭い画面では、画面の上に重ねて引き出す。広い画面(md: 768px 以上)では、いつも横に並べる形
     (md:drawer-open)にし、閉じるときは幅を0にして隠す(下)。サイドバーは上の列の下から始め、上の列を隠さない
     (狭い画面で引き出したときも、同じボタンで閉じられるように) -->
<div class="drawer md:drawer-open">
  <!-- 引き出しの仕組み(daisyUI)のための、見えないチェックボックス。Tab で止まらず、読み上げにも出さない
       (開け閉めは三本線のボタンで行う) -->
  <input
    id="sidebar"
    type="checkbox"
    class="drawer-toggle"
    tabindex="-1"
    aria-hidden="true"
    bind:checked={drawerOpen}
    bind:this={drawerToggle}
    onfocus={() => {
      // Safari は外を押して閉じたとき、閉じた後(三本線のボタンに戻した後)にここを選ぶため、戻し直す
      if (!drawerOpen) narrowMenu?.focus();
    }}
  />
  <!-- 広い画面の開け閉めは、狭い画面の引き出しと同じ動き(0.3秒で、終わりをゆるめる)で滑らせる。
       サイドバーの列の幅を0と240pxの間で変え(中身の列も、それに合わせて横にずれる)、サイドバーは同じだけ左へずらす
       (右の端が列の端と一緒に動き、滑って出入りするように見える。ずらす動きは daisyUI の引き出しのもの)。
       開いたときの列の幅(w-60)は、Sidebar.svelte のサイドバーの幅と同じにする(幅の決まっていない auto には、少しずつ変える動きを付けられないため)。
       閉じたら見えなくし(invisible)、Tab でも選べないようにする。動きを減らす設定では動かさない(motion-safe)。
       列の動きは、daisyUI が付けている0.1秒の待ちを外し(delay-0)、サイドバーのずれと同時に始める。
       動き方も、サイドバーのずれ(daisyUI)と同じ CSS の ease-out にする(Tailwind の ease-out は別の曲線で、途中で端がずれるため)。
       daisyUI の「開いておく(drawer-open)のをやめる」形では閉じない。暗い幕を出したまま滑らせて隠すため、
       閉じた一瞬だけ中身が暗くなり、光ったように見えた。
       境目をまたいだ瞬間は、中のものも含めて動きを止める(上の crossing)。
       広い画面では、知らせがサイドバーの手前に出るため、下の行を選んでも知らせの裏に止めないよう、知らせの高さを避けて動かす
       (scroll-padding.ts)。一番下の行も知らせの上まで動かせるよう、サイドバーの下にも同じ高さを空ける
       (狭い画面では、引き出したサイドバーが知らせの手前に出るため、どちらも要らない)。
       中身より前に置く(Tab・読み上げで、左に並べたサイドバーを先にたどるように。並ぶ位置は daisyUI が列を決めていて、変わらない) -->
  <div
    bind:this={drawerSide}
    onfocusout={focusMenuIfHidden}
    class={[
      "drawer-side top-14 h-[calc(100dvh-3.5rem)] md:scroll-pb-(--reserved-bottom) md:motion-safe:transition-[width,visibility] md:motion-safe:delay-0 md:motion-safe:duration-300 md:motion-safe:ease-[ease-out]",
      "md:[&>nav]:pb-[calc(var(--reserved-bottom,0px)+0.5rem)]",
      sidebarOpen ? "md:w-60" : "md:invisible md:w-0 md:[&>nav]:-translate-x-full",
      { "transition-none! **:transition-none!": crossing },
    ]}
    style:top={headerHeight === undefined ? undefined : `${headerHeight}px`}
    style:height={belowHeader}
  >
    <!-- 外を押して閉じるための幕(daisyUI)。読み上げには出さない(広い画面でも読み上げからは押せてしまい、隠れた引き出しが開いたことになるため。
         閉じるのは Esc・メニューのボタンでできる) -->
    <label for="sidebar" class="drawer-overlay" aria-hidden="true"></label>
    <Sidebar onnavigate={() => (drawerOpen = false)} />
  </div>
  <!-- 引き出している間は、後ろの中身を操作できなくする(Tab でたどれず、読み上げでも読まない)。上の列は、閉じるために残す -->
  <div class="drawer-content" inert={drawerOpen && !wide.current}>
    <!-- 上の列の下の高さいっぱいまで広げ、縦に並べる(メモがないときの文言を、画面の上下の真ん中あたりに出せるように) -->
    <main
      id="main"
      class="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl flex-col gap-4 p-4"
      style:min-height={belowHeader}
    >
      {@render children()}
    </main>
  </div>
</div>
{@render notices?.(drawerOpen && !wide.current)}
