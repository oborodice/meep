<script lang="ts">
  import PlusIcon from "@lucide/svelte/icons/plus";
  import { SvelteSet } from "svelte/reactivity";
  import type { Category } from "#shared/category";
  import Icon from "../../ui/Icon.svelte";
  import AddCategory from "../../categories/AddCategory.svelte";
  import CategoryActions from "../../categories/CategoryActions.svelte";
  import CategoryNameInput from "../../categories/CategoryNameInput.svelte";
  import { categories } from "../../categories/categories.svelte";
  import { announce } from "../../ui/Announcer.svelte";
  import { focusIfLost, refocusRemovedRow } from "../../focus/lost-focus";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import { focusableOutdatedNotice } from "../../sync/SyncStatus.svelte";
  import { route } from "../route.svelte";
  import { ALL, categoryRoute, ROUTE_NAMES, TRASH, type Route } from "../routes";

  // 今の画面の行の見た目(下の一覧の説明)。左の端の内側に、文字の色の縦の線を引く(飾り。中身のない ::before のため、読み上げには出ない)。
  // 線をアプリの青にすると、青を薄く塗った行の上では、暗いテーマで見分けにくい(コントラスト比が 3 に届かない)ため。
  // ハイコントラストの表示では、背景の色が消されて線も消えるため、決まった文字の色(CanvasText)のまま描かせる
  const CURRENT_ROW = [
    "menu-active font-bold forced-colors:outline-none",
    "relative before:absolute before:inset-y-2 before:left-1 before:w-[3px] before:rounded-full before:bg-base-content",
    "forced-colors:before:bg-[CanvasText] forced-colors:before:forced-color-adjust-none",
  ].join(" ");
  // どの行にも付ける、行の高さ。文字の1行を 20px にし、上下の余白(6px ずつ)と合わせて、名前の入力欄と同じ 32px にする
  // (daisyUI の一覧のままの 21px では 1px 高く、行が入力欄に変わると、下の行が動いたため)。
  // 指で触る端末(スマホ)では、指で押しやすい高さにする(app.css の touch の大きさ)。
  // daisyUI の一覧の行は、中身を上に寄せるため、真ん中に置き直す
  const ROW_HEIGHT = "leading-5 not-pointer-fine:min-h-touch not-pointer-fine:content-center";

  // どの行(li)にも付ける。キーボードで選んだ所・名前を書いている入力欄のある行を、上の行の知らせ(長すぎる名前。CategoryNameInput.svelte)より
  // 手前に出し、下が透けないように塗る(知らせに隠れると、どこを選んでいるか・何を打っているかが見えないため)
  const FOCUSED_ON_TOP = [
    "has-focus-visible:z-20 has-focus-visible:bg-base-100",
    "focus-visible:z-20 focus-visible:bg-base-100",
  ].join(" ");

  // 画面を選んだ後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let { onnavigate }: { onnavigate: () => void } = $props();

  // 新しいカテゴリの名前を入力しているか
  let adding = $state(false);
  // 名前を変えているカテゴリの ID(その行が、名前の入力欄に変わる)。長すぎる名前・画面が変わって離れた名前の入力欄は残るため、
  // ほかの行の名前も変え始めると、2つ以上になる(1つだけにすると、残した入力欄が書いた名前ごと消える)
  const renaming = new SvelteSet<string>();
  let nav: HTMLElement | undefined;
  let addButton = $state<HTMLButtonElement>();

  // 押した・使っていたもの(名前の入力欄・削除のボタン)が消えたときに、次に選ぶ場所。消えた後(画面が変わった後)に選ぶ
  // (キーボードで続けて動けるように。選んでいた場所がなくなると、ページの頭からたどり直しになるため)。
  // ほかが選び直していたら、そのままにする(狭い画面で、足したカテゴリに移ってサイドバーを閉じると、AppShell.svelte が
  // メニューのボタンを選ぶため。閉じたサイドバーの中は選ばない)
  function focusAfterUpdate(find: () => HTMLElement | null | undefined) {
    return focusIfLost(() => [find()]);
  }
  const linkTo = (to: Route) => () =>
    nav?.querySelector<HTMLAnchorElement>(`a[href="${CSS.escape(route.path(to))}"]`);

  // 書いた名前で変える。やめた・空・書き換えていないなら変えない(null)。
  // キーで終えたら、その行のリンクを選ぶ(マウスでほかを押して終えたときは、押した所のまま)
  function finishRename(category: Category, name: string | null, byKey: boolean) {
    renaming.delete(category.id);
    const renamed = name !== null && categories.rename(category.id, name);
    // 読み上げでは、離れた先を読むだけで、変えたことが分からないため(キーでは、選び直す行の新しい名前を読む)
    if (renamed && !byKey) announce("カテゴリの名前を変更しました。");
    if (byKey) void focusAfterUpdate(linkTo(categoryRoute(category.id)));
  }

  // 足し終えた。キーで終えたら、足したカテゴリの行を選ぶ。やめたなら「カテゴリを追加」に戻る
  function finishAdd(added: string | null, byKey: boolean) {
    adding = false;
    if (byKey) void focusAfterUpdate(added ? linkTo(categoryRoute(added)) : addAgain);
  }
  // 画面が古い間は「カテゴリを追加」を止めていて選べないため、止めた所を選んでいたときと同じく、
  // 更新するよう伝える知らせを選ぶ。知らせも止まっていて選べない(狭い画面で引き出している)なら、今の画面の行のリンクを選ぶ
  function addAgain() {
    if (!syncStatus.outdated) return addButton;
    return focusableOutdatedNotice() ?? linkTo(route.current)();
  }

  // ここで最後に消したカテゴリの ID
  let removedHere: string | undefined;
  // 選んでいる所(リンク・ボタン・名前の入力欄・削除の確かめ)のある行のカテゴリが消されたら、
  // 隣の行(次、なければ前)、なければ「全てのメモ」を選ぶ。ここで消したなら、行のリンクを選ぶ。
  // ほかの端末・タブで消されたなら、リンクではなく、行(li)そのものを選ぶ。気付かずに打った Enter で、隣のカテゴリを開かないように。
  // 名前の入力欄が残っている行(長すぎる名前・画面が変わって離れた名前。CategoryNameInput.svelte)は、選ぶリンクがないため、飛ばしてその先の行にする
  $effect.pre(() => {
    const ids = categories.ids;
    const focused = document.activeElement?.closest<HTMLElement>("li[data-category]");
    const here = focused?.dataset.category === removedHere;
    const linkOrRow = (link: HTMLElement | null | undefined) => (here ? link : link?.closest("li"));
    refocusRemovedRow(
      [...(nav?.querySelectorAll<HTMLElement>("li[data-category]") ?? [])].filter(
        (row) => row.querySelector("a") || row.contains(document.activeElement),
      ),
      (row) => ids.has(row.dataset.category ?? ""),
      (row) => linkOrRow(row.querySelector("a")),
      () => linkOrRow(linkTo(ALL)()),
    );
  });

  // リンクのままにし、新しいタブで開く等(修飾キー付き・左以外のボタン)はブラウザに任せる
  function go(e: MouseEvent, to: Route) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    route.go(to);
    onnavigate();
  }
</script>

<!-- 長い名前は1行で切って「…」にし、マウスを乗せると全体を出す(title)。
     指で触る端末(スマホ)では、乗せて見ることができず、ボタンも大きくて7文字ほどしか出ないため、2行まで出して、初めが似た名前を見分けられるようにする。
     行間を詰め(16px)、2行でも行の高さ(touch)に収める(名前の入力欄に変わっても、下の行が動かないように)。
     行からはみ出す文字(絵文字・「É」等)の上の端が切れないよう、上に 2px の余白をとり、その分だけ上へずらす(行の高さは変わらない)。
     切れた3行目がそうした文字で始まると、その上の端が2行目の下に点のように見えるが、隠すと「g」等の下の端まで切れるため、そのままにする。
     それでも切れた名前は、上の列の名前を押すと全体が見える -->
<!-- カテゴリの行は、右端に名前の変更と削除のボタン(鉛筆・ゴミ箱)を置き、名前はその手前で切る
     (名前の右の余白を、2つのボタンの幅より少し広くとる。指で触る端末では、大きくしたボタンに合わせて広げる。
     文字を大きくしても、幅の上限(CategoryActions.svelte)の2つ分と、その左右の空きまで)。
     鉛筆を押すと、その行が名前の入力欄に変わる(カテゴリを追加するときと同じ形。確かめの画面を出すほどの操作ではないため)。
     ボタンは、マウスを乗せた行・選んだ行(行のリンクを選んだときも。キーボードで、次の Tab で行く先が見えるように)・今の画面の行に出す。指で触る端末(スマホ)では、どの行にもいつも出す。
     「⋮」のメニューにまとめないのは、操作が2つだけで、開く手間を省けるため -->
{#snippet item(to: Route, name: string, category?: Category)}
  {const active = $derived(route.is(to))}
  <!-- tabindex="-1": アプリが選ぶため(ほかで消されたカテゴリの隣として。上の removedHere。画面が古くなったときは AppShell.svelte)。Tab では止まらない -->
  <li
    class={["group relative rounded-field", FOCUSED_ON_TOP]}
    tabindex="-1"
    data-category={category?.id}
  >
    {#if category && renaming.has(category.id)}
      <CategoryNameInput
        initial={category.name}
        onfinish={(name, byKey) => finishRename(category, name, byKey)}
      />
    {:else}
      <a
        href={route.path(to)}
        class={[
          ROW_HEIGHT,
          active && CURRENT_ROW,
          category && "pr-[min(4.5rem,96px+0.5rem)] not-pointer-fine:pr-[min(6rem,96px+0.5rem)]",
        ]}
        aria-current={active ? "page" : undefined}
        title={name}
        onclick={(e) => go(e, to)}
      >
        <span
          class="not-pointer-fine:-mt-0.5 not-pointer-fine:line-clamp-2 not-pointer-fine:pt-0.5 not-pointer-fine:leading-4 not-pointer-fine:wrap-anywhere pointer-fine:truncate"
        >
          {name}
        </span>
      </a>
      {#if category}
        <!-- 2つのボタンを包む枠。行(li)の直下にあるため、daisyUI の一覧の形が、行の項目と同じく、余白・マウスを乗せた
             ときと押したときの背景・指の形のカーソルを付ける。どちらかのボタンに乗せると、2つを包む背景まで出たため、
             余白と背景を消し、カーソルも戻す(色・カーソルは、中のボタンが自分で出す)。
             画面が古い間は、2つのボタンを止める(App.svelte の書く欄・カードと同じ理由)。行を選んで移るのは止めない。
             名前を変えている途中の入力欄は止めない(止めると選択がページの頭に落ち、続きを書けないため) -->
        <div
          class={[
            "absolute top-1/2 right-1 -translate-y-1/2 cursor-auto bg-transparent p-0",
            "group-hover:opacity-100 group-focus-within:opacity-100 not-pointer-fine:opacity-100",
            active ? "opacity-100" : "opacity-0",
          ]}
          inert={syncStatus.outdated}
        >
          <CategoryActions
            {category}
            onrename={() => renaming.add(category.id)}
            onremove={() => (removedHere = category.id)}
          />
        </div>
      {/if}
    {/if}
  </li>
{/snippet}

<!-- 並びは、上から「全てのメモ → 各カテゴリ → カテゴリを足す → ゴミ箱」。ゴミ箱は画面の下に固定せず、続けて並べる。
     行の間はどれも同じにする(全てのメモとカテゴリの間を空けていないため、ゴミ箱の前だけ空けると、そろわずに見える)。
     カテゴリを足す行は、足したカテゴリが出る並びの一番下に置き、文字を薄くして、カテゴリの1つに見えないようにする。
     行の高さはほかの行にそろえる(スマホで押しやすいように)。
     押すと、同じ場所が名前の入力欄に変わる -->
<!-- 背景はページと同じ色にし、右の境界に、上の列の下と同じ線を引いて分ける(場所の区切りは線にそろえる)。
     前は背景を一段濃く(base-200)していたが、ページとの差がごくわずかで(明るさ98%と100%、暗いテーマで23%と25%)、
     特に暗いテーマでは見分けられなかったため。
     読み上げの名前は、開け閉めする三本線のボタンと同じ「メニュー」にする(中は画面の行き先で、メモの一覧は main のため)。
     文字が大きいと、決めた幅がスマホの画面より広くなり、行の右端のボタンが画面の外に出るため、狭い画面では画面の幅までにする。
     広い画面では付けない(開け閉めで幅の変わる列に合わせて縮み、滑って出入りしなくなるため) -->
<nav
  aria-label="メニュー"
  class="min-h-full w-sidebar border-r border-line bg-base-100 p-2 max-md:max-w-full"
  bind:this={nav}
>
  <!-- 今の画面の行は、アプリの青を薄く塗り、文字はふつうの色にする。daisyUI の既定(neutral)は、どちらのテーマでも黒に近く、
       暗いテーマでは周りと見分けにくく、明るいテーマでは、ほかが青の中でそこだけ白黒に見えたため。
       文字を太くし、左の端に縦の線を引く(色だけで分けないように。色を見分けにくい人にも、塗りが消えるハイコントラストの表示でも分かり、
       そこで選んだときの線とも見分けられる)。ハイコントラストの表示では、daisyUI が今の画面の行を線で囲むが、
       選んだときの線と同じ形で見分けられないため、外す(選んだときの線は app.css が出す) -->
  <ul
    class="menu w-full [--menu-active-bg:color-mix(in_oklab,var(--color-primary)_20%,transparent)] [--menu-active-fg:var(--color-base-content)]"
  >
    {@render item(ALL, ROUTE_NAMES.all)}
    {#each categories.list as category (category.id)}
      {@render item(categoryRoute(category.id), category.name, category)}
    {/each}
    <!-- カテゴリを足すのも、画面が古い間は止める。ただし、名前を書いている途中の入力欄は止めない(名前の変更と同じ理由)。
         文字は、ほかの行と同じ14px(押せる所のため、小さくしない)。
         色は控えめな文字と同じ70%(60%では、マウスを乗せた・選んだときの背景の上で比が4.4しかなかった) -->
    <li class={FOCUSED_ON_TOP} inert={syncStatus.outdated && !adding}>
      {#if adding}
        <AddCategory onfinish={finishAdd} {onnavigate} />
      {:else}
        <button
          type="button"
          class={["text-sm text-base-content/70", ROW_HEIGHT]}
          onclick={() => (adding = true)}
          bind:this={addButton}
        >
          <Icon icon={PlusIcon} size="sm" />
          カテゴリを追加
        </button>
      {/if}
    </li>
    {@render item(TRASH, ROUTE_NAMES.trash)}
  </ul>
</nav>
