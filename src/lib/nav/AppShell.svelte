<script lang="ts">
  import MenuIcon from "@lucide/svelte/icons/menu";
  import { tick, type Snippet } from "svelte";
  import { APP_NAME } from "../app-name";
  import { MediaQuery } from "svelte/reactivity";
  import IconButton from "../ui/IconButton.svelte";
  import { categories } from "../categories/categories.svelte";
  import { route } from "./route.svelte";
  import { openBackLayer } from "./back-layer";
  import { ROUTE_NAMES } from "./routes";
  import PageTitle from "./PageTitle.svelte";
  import RouteAnnouncer from "./RouteAnnouncer.svelte";
  import Sidebar from "./Sidebar.svelte";
  import { focusWhenVisible } from "../focus/focus-when-visible";
  import { readSidebarOpen, saveSidebarOpen } from "./sidebar-open";
  import { syncStatus } from "../sync/sync-status.svelte";
  import { reserveTop } from "../focus/scroll-padding";
  import { contentStart, focusFirst } from "../focus/lost-focus";
  import { isImeKey } from "../ime";

  // actions: 上の列の右に置くもの。children: 画面の中身。
  // notices: 画面の下に重ねて出す知らせ。中身の外に置く(引き出している間に中身を止めても、読み上げられるように)。
  // 知らせは、上の列の下から画面の一番下までの囲み(左右の範囲は中身と同じ)を基準に、位置と幅を決める。
  // 知らせがサイドバーの裏に隠れているか(狭い画面で引き出している間)を渡す(知らせの側で、ボタン等を Tab で選べなくする)
  let {
    actions,
    children,
    notices,
  }: { actions: Snippet; children: Snippet; notices?: Snippet<[actionsCovered: boolean]> } =
    $props();

  // 狭い画面で、サイドバーを引き出しているか。いつも閉じて始める
  let drawerOpen = $state(false);
  // 広い画面で、サイドバーを開いておくか。端末に覚える
  let sidebarOpen = $state(readSidebarOpen());
  // 広い画面の開け閉めで、サイドバーの列と知らせの囲みを動かす時間と動き方。同じにし、知らせが中身とずれずに動くようにする
  const SLIDE = "md:motion-safe:duration-300 md:motion-safe:ease-[ease-out]";

  // 今の画面の名前。カテゴリは、その名前(読み終える前・ないカテゴリは空)
  const title = $derived.by(() => {
    const current = route.current;
    return current.kind === "category"
      ? (categories.get(current.id)?.name ?? "")
      : ROUTE_NAMES[current.kind];
  });

  // タブの題は「今の画面の名前 - アプリ名」(タブが並んだとき・履歴で、どの画面か分かるように。
  // 狭いタブで後ろが切れても、画面の名前が残るよう前に置く)。名前がまだないカテゴリはアプリ名だけ。
  // 消えたら(サインアウトしてサインイン画面になる等)、アプリ名だけに戻す
  $effect(() => {
    document.title = title ? `${title} - ${APP_NAME}` : APP_NAME;
    return () => (document.title = APP_NAME);
  });

  // 上の列の高さ(名前を広げると高くなる)。サイドバー・画面の中身を、その下に合わせるため。
  // 測るまでは、1行分の高さ(上の列の最低の高さ)を使う
  let headerHeight: number | undefined = $state();
  const headerBottom = $derived(headerHeight === undefined ? "3.5rem" : `${headerHeight}px`);
  // 上の列の高さを、ページの上で隠れる高さにする(選んだ所を、上の列の裏に止めないように。scroll-padding.ts)
  $effect(() => {
    if (headerHeight !== undefined) return reserveTop(headerHeight);
  });
  // 上の列の下に残る、画面の高さ
  const belowHeader = $derived(`calc(100dvh - ${headerBottom})`);

  // 狭い画面と広い画面の境目。Tailwind の md と同じ値(ブラウザの文字の大きさに合わせて動く rem)にする。px で書くと、
  // 文字の大きさが 16px でないときに md: の並びと食い違い、メニューを重ねて出しているのに、後ろの中身を止めない幅ができる。
  // 窓の幅や画面の向きを変えて境目をまたいだ瞬間だけ、
  // サイドバーまわりの動きを止める(crossing)。止めないと、狭い画面になるときは一瞬画面が暗くなってサイドバーが滑って消え、
  // 広い画面になるときはサイドバーが滑って出る。利用者が開け閉めしたのではないのに、勝手に動くため。
  // 動きが始まるのは、印を付けた次の描画なので、2回描画した後に外す。
  // 外す前にまたいだら(すぐに向きを戻した等)、前の外す予定は取りやめ、またいだ所から数え直す(早く外れて動かないように)
  const wide = new MediaQuery("min-width: 48rem");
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

  // 三本線のボタンを選ぶ。上の列にあるため、見出しと同じく、一覧を動かさない(lost-focus.ts の focusFirst)
  const focusMenu = (menu: HTMLButtonElement | undefined) => menu?.focus({ preventScroll: true });

  // 三本線のボタン・サイドバーの中で選んでいた所が隠れて選択が外れたら、ページの頭に落とさず、見えている三本線のボタンを選ぶ。
  // 境目をまたいで、片方の三本線のボタン・閉じたサイドバーの中が隠れたとき。サイドバーから開いた確かめの画面を、
  // またいだ後に閉じ、開いたボタンが隠れていて戻れなかったときも
  let wideMenu = $state<HTMLButtonElement>();
  function focusMenuIfHidden(e: FocusEvent) {
    if (e.relatedTarget !== null) return;
    // checkVisibility のない古い Safari(17.4 より前)では、見えているとみなし、何もしない
    const target = e.target as Element;
    if (!target.checkVisibility || target.checkVisibility({ visibilityProperty: true })) return;
    focusMenu(wide.current ? wideMenu : narrowMenu);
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
  // サイドバーの今の画面の行のリンク(ないカテゴリの画面・名前を書いている間はない)
  const currentRow = () => drawerSide.querySelector<HTMLElement>('nav a[aria-current="page"]');
  // なければ最初の項目
  const currentLink = () => currentRow() ?? drawerSide.querySelector<HTMLElement>("nav a");
  $effect(() => {
    if (drawerOpen === wasDrawerOpen) return;
    wasDrawerOpen = drawerOpen;
    if (drawerOpen) {
      const target = currentLink();
      // 閉じたら、選び直すのをやめる(この処理が、閉じたときにもう一度動く前に、やめる関数を呼ぶ)
      if (target) return focusWhenVisible(target);
    } else if (
      drawerSide.contains(document.activeElement) ||
      document.activeElement === drawerToggle ||
      document.activeElement === document.body
    ) {
      focusMenu(narrowMenu);
    }
  });

  // サイドバーの今の画面の行を、見える範囲の端までスクロールする(もう見えていれば、動かさない)。
  // scrollIntoView は使わない。Chromium では、次の Tab がその行から始まり、最初の Tab で「メモへ移動」を選べなくなるため
  function revealCurrentRow() {
    const row = currentRow();
    // サイドバーの中を選んでいる・名前を書いているなら、そこが見えなくならないよう、動かさない
    // (今のカテゴリを消して、アプリが隣の行を選んだとき等)
    if (!row || drawerSide.contains(document.activeElement)) return;
    const { top, bottom } = row.getBoundingClientRect();
    const view = drawerSide.getBoundingClientRect();
    if (top < view.top) drawerSide.scrollTop -= view.top - top;
    else if (bottom > view.bottom) drawerSide.scrollTop += bottom - view.bottom;
  }

  // 広い画面で、今の画面の行がサイドバーの見える範囲の外にあれば、端に見える所までスクロールする。カテゴリが多いと、
  // 読み込み直したときや「戻る」で移ったときに、外にあることがあるため。狭い画面では、引き出したときに行を選び、見える(上)。
  // 画面を移ったとき・行が出たとき(カテゴリは、端末から読み終えてから出る)・広い画面になったときだけに見る。
  // 名前や並びが変わっただけでは動かさない(ほかの端末からの変更で、見ている所・名前を書いている欄がずれないように)。
  // ゴミ箱の行も、カテゴリを読み終えるまで待つ(カテゴリが上に並ぶと、下へずれるため)
  const inMenu = $derived(
    categories.loaded &&
      (route.current.kind !== "category" || categories.ids.has(route.current.id)),
  );
  // 見せる行の画面(なければ null)。画面そのものではなくパスで比べる(大きく見る画面を閉じたとき等、履歴を戻すと、
  // 同じ画面でも別の物になるため)
  const pathToReveal = $derived(wide.current && inMenu ? route.path(route.current) : null);
  $effect(() => {
    // 画面の中身が、ほかの画面に移すことがある(ほかで消されたカテゴリ等)。その行に印が付くのを待ってから探す
    if (pathToReveal !== null) void tick().then(revealCurrentRow);
  });

  // 引き出している間は、スマホの「戻る」で閉じ、画面は移らない(後ろの画面だけが移り、アプリから出ることもあったため)。
  // 画面を選んで閉じたときは、印は選んだ画面に置き換わっていて、戻さない(back-layer.ts)
  $effect(() => {
    if (!drawerOpen) return;
    const layer = openBackLayer(() => (drawerOpen = false));
    return () => layer.dispose();
  });

  // 画面が古くなると、サイドバーのカテゴリのボタンを止める(Sidebar.svelte)。引き出している間にそこを選んでいたら、
  // 今の画面の項目を選ぶ(止めたボタンからは選択がページの頭に落ちる。ふだんは更新するよう伝える知らせを選ぶ(SyncStatus.svelte)が、
  // 引き出している間は、知らせはサイドバーの裏に隠れるため(Notices.svelte))
  $effect(() => {
    if (!syncStatus.outdated || !drawerOpen || wide.current) return;
    const active = document.activeElement;
    if (drawerSide.contains(active) && active?.closest("[inert]")) currentLink()?.focus();
  });

  // 引き出している間は、Esc で閉じる。確かめの画面(dialog)の Esc・名前の入力欄の Esc(やめる)・変換中の Esc・
  // 開いているメニュー(popover。上の列の設定等)の Esc は、そちらに任せ、閉じない(手前の1つだけを閉じるように)
  function closeOnEscape(e: KeyboardEvent) {
    if (!drawerOpen || e.key !== "Escape" || isImeKey(e) || e.defaultPrevented) return;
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
     (中身の幅に収めると、広い画面ではボタンが真ん中に来て、左の端に開くサイドバーと離れる)。
     指で触る端末(スマホ)では、ボタンが大きくなる(IconButton)分、上下の余白を詰め、高さ(56px)を変えない。
     窓が文字の大きさに比べて狭ければ(app.css の bar)、画面の名前を、ボタンの下の行に分ける(ボタンの横では、1文字も入らないことがあるため)。
     そのときは、左右の余白と、右のボタンの間も詰める(文字が 32px のとき、幅 320px のスマホに、ボタン3つがちょうど収まる)。
     名前がまだないカテゴリでも、名前1行の高さを空けておく(後から名前が出たときに、中身が下へずれないように)。
     指で触る端末で、切れた名前を押す高さ(PageTitle)までは空けない(その名前が出ると、少しずれる)。いつも空けると、短い名前でも列が高くなり、小さい画面で見えるメモが減るため -->
<header
  class="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-line bg-base-100 px-4 py-2 not-pointer-fine:py-1 max-bar:flex-wrap max-bar:gap-y-0 max-bar:px-2"
  bind:offsetHeight={headerHeight}
>
  <!-- Tab で最初に選ぶ所。選んでいる間だけ、上の列のすぐ下(サイドバーの最初の行の上)に重ねて出す(並びをずらさないように。
       上の列の中に出すと、画面の名前が半端に隠れたため)。選んでいない間は、読み上げにだけ出す -->
  <a
    href="#main"
    class="btn btn-sm button-frame absolute top-full left-4 z-10 mt-4 shadow-sm not-focus:sr-only"
    onclick={skipToMemos}
  >
    メモへ移動
  </a>
  <!-- 開け閉めのボタン。狭い画面と広い画面で、どちらかだけを出す(覚える状態が違うため) -->
  <IconButton
    icon={MenuIcon}
    label="メニュー"
    size="md"
    class="md:hidden"
    aria-expanded={drawerOpen}
    onclick={() => (drawerOpen = !drawerOpen)}
    bind:element={narrowMenu}
    onfocusout={focusMenuIfHidden}
  />
  <IconButton
    icon={MenuIcon}
    label="メニュー"
    size="md"
    class="hidden md:inline-flex"
    aria-expanded={sidebarOpen}
    onclick={toggleSidebar}
    bind:element={wideMenu}
    onfocusout={focusMenuIfHidden}
  />
  <div class="min-w-0 max-bar:order-last max-bar:min-h-7 max-bar:w-full">
    <PageTitle {title} />
  </div>
  <RouteAnnouncer {title} />
  <!-- 右に置くものは縮めない(長い名前に押されて、ボタンの文字が折れないように。縮むのは名前の方) -->
  <div class="ml-auto flex shrink-0 items-center gap-2 max-bar:gap-1">
    {@render actions()}
  </div>
</header>

<!-- daisyUI の引き出す欄: 狭い画面では、画面の上に重ねて引き出す。広い画面(Tailwind の md から)では、いつも横に並べる形にし、
     閉じるときは幅を0にして隠す(下)。サイドバーは上の列の下から始め、上の列を隠さない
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
      if (!drawerOpen) focusMenu(narrowMenu);
    }}
  />
  <!-- 広い画面の開け閉めは、狭い画面の引き出しと同じ動き(0.3秒で、終わりをゆるめる)で滑らせる。
       サイドバーの列の幅を0とサイドバーの幅の間で変え(中身の列も、それに合わせて横にずれる)、サイドバーは同じだけ左へずらす
       (右の端が列の端と一緒に動き、滑って出入りするように見える。ずらす動きは daisyUI の引き出しのもの)。
       開いたときの列の幅は、中身に任せず(auto)、サイドバーの幅を書く(auto には、少しずつ変える動きを付けられないため)。
       閉じたら見えなくし、Tab でも選べないようにする。動きを減らす設定では動かさない。
       列の動きは、daisyUI が付けている0.1秒の待ちを外し、サイドバーのずれと同時に始める。
       動き方も、サイドバーのずれ(daisyUI)と同じ CSS の ease-out にする(Tailwind の ease-out は別の曲線で、途中で端がずれるため)。
       daisyUI の「開いておくのをやめる」形では閉じない。暗い幕を出したまま滑らせて隠すため、
       閉じた一瞬だけ中身が暗くなり、光ったように見えた。
       境目をまたいだ瞬間は、中のものも含めて動きを止める(上の crossing)。
       中身より前に置く(Tab・読み上げで、左に並べたサイドバーを先にたどるように。並ぶ位置は daisyUI が列を決めていて、変わらない) -->
  <div
    bind:this={drawerSide}
    onfocusout={focusMenuIfHidden}
    class={[
      "drawer-side md:motion-safe:transition-[width,visibility] md:motion-safe:delay-0",
      SLIDE,
      sidebarOpen ? "md:w-sidebar" : "md:invisible md:w-0 md:[&>nav]:-translate-x-full",
      { "transition-none! **:transition-none!": crossing },
    ]}
    style:top={headerBottom}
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
      class="mx-auto flex max-w-column flex-col p-gutter"
      style:min-height={belowHeader}
    >
      {@render children()}
    </main>
  </div>
</div>
<!-- 知らせの囲み。上の列の下から画面の下までにし、知らせが多くても、上の列の裏に入らないようにする(Notices.svelte が、この高さまでに収める)。
     長い文言を中で動かす知らせ(ClosableNotice.svelte)も、残る高さ(--below-header)に合わせる。
     画面の中身に重なるため、押す・払うは受けず、知らせだけが受ける。
     広い画面でサイドバーを開いている間は、サイドバーの列の幅だけ左を空け、知らせを、画面ではなく一覧の列の真ん中に出す。
     開け閉めでは、サイドバーの列の幅と一緒に動かす。
     中身の中に貼り付けて(sticky)置けば位置は自然に合うが、知らせのボタンを選んだときに、ブラウザがページを動かしてしまう -->
<div
  class={[
    "pointer-events-none fixed inset-x-0 bottom-0 md:motion-safe:transition-[left]",
    SLIDE,
    sidebarOpen && "md:left-sidebar",
    { "transition-none!": crossing },
  ]}
  style:top={headerBottom}
  style:--below-header={belowHeader}
>
  {@render notices?.(drawerOpen && !wide.current)}
</div>
