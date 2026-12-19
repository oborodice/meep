<script lang="ts">
  import type { Category } from "#shared/category";
  import Icon from "../ui/Icon.svelte";
  import AddCategory from "../categories/AddCategory.svelte";
  import CategoryActions from "../categories/CategoryActions.svelte";
  import CategoryNameInput from "../categories/CategoryNameInput.svelte";
  import { categories } from "../categories/categories.svelte";
  import { focusIfLost, refocusRemovedRow } from "../focus/lost-focus";
  import { syncStatus } from "../sync/sync-status.svelte";
  import { focusableUpdateButton } from "../sync/SyncStatus.svelte";
  import { route } from "./route.svelte";
  import { ALL, categoryRoute, NAMES, TRASH, type Route } from "./routes";

  // 今の画面の行の見た目(下の一覧の説明)。左の端の内側に、文字の色の縦の線を引く(飾り。中身のない ::before のため、読み上げには出ない)。
  // 線をアプリの青にすると、青を薄く塗った行の上では、暗いテーマで見分けにくい(コントラスト比が 3 に届かない)ため。
  // ハイコントラストの表示では、背景の色が消されて線も消えるため、決まった文字の色(CanvasText)のまま描かせる
  const CURRENT_ROW = [
    "menu-active font-bold forced-colors:outline-none",
    "relative before:absolute before:inset-y-2 before:left-1 before:w-[3px] before:rounded-full before:bg-base-content",
    "forced-colors:before:bg-[CanvasText] forced-colors:before:forced-color-adjust-none",
  ].join(" ");

  // 画面を選んだ後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let { onnavigate }: { onnavigate: () => void } = $props();

  // 新しいカテゴリの名前を入力しているか
  let adding = $state(false);
  // 名前を変えているカテゴリの ID(その行が、名前の入力欄に変わる)
  let renaming = $state<string | null>(null);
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

  // 書いた名前で変える(変えていなければ、層が保存も送信もしない)。やめた・空なら変えない。
  // キーで終えたら、その行のリンクを選ぶ(マウスでほかを押して終えたときは、押した所のまま)
  function finishRename(category: Category, name: string | null, byKey: boolean) {
    renaming = null;
    if (name !== null) categories.rename(category.id, name);
    if (byKey) void focusAfterUpdate(linkTo(categoryRoute(category.id)));
  }

  // 足し終えた。キーで終えたら、足したカテゴリの行を選ぶ。やめたなら「カテゴリを追加」に戻る
  function finishAdd(added: string | null, byKey: boolean) {
    adding = false;
    if (byKey) void focusAfterUpdate(added ? linkTo(categoryRoute(added)) : addAgain);
  }
  // 画面が古い間は「カテゴリを追加」を止めていて選べないため、止めた所を選んでいたときと同じく、同期の知らせの
  // 更新ボタンを選ぶ。知らせも止まっていて選べない(狭い画面で引き出している)なら、今の画面の行を選ぶ(AppShell.svelte と同じ)
  function addAgain() {
    if (!syncStatus.outdated) return addButton;
    return focusableUpdateButton() ?? linkTo(route.current)();
  }

  // カテゴリを消す直前に、次に選ぶ行を決める。隣のカテゴリ(次、なければ前)、なければ全てのメモ
  function beforeRemove(category: Category) {
    const list = categories.list;
    const i = list.findIndex((item) => item.id === category.id);
    const neighbor = list[i + 1] ?? list[i - 1];
    void focusAfterUpdate(linkTo(neighbor ? categoryRoute(neighbor.id) : ALL));
  }

  // ほかの端末・タブで、選んでいる所(リンク・ボタン・名前の入力欄・削除の確かめ)のある行のカテゴリが消されたら、
  // ここで消したときと同じく、隣の行、なければ「全てのメモ」を選ぶ
  $effect.pre(() => {
    const ids = categories.ids;
    refocusRemovedRow(
      [...(nav?.querySelectorAll<HTMLElement>("li[data-category]") ?? [])],
      (row) => ids.has(row.dataset.category ?? ""),
      (row) => row.querySelector("a"),
      linkTo(ALL),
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

<!-- 長い名前は1行で切って「…」にし、マウスを乗せると全体を出す(title)。スマホでは、上の列の名前を押すと全体が見える -->
<!-- カテゴリの行は、右端に名前の変更と削除のボタン(鉛筆・ゴミ箱)を置き、名前はその手前で切る。
     鉛筆を押すと、その行が名前の入力欄に変わる(カテゴリを追加するときと同じ形。確かめの画面を出すほどの操作ではないため)。
     ボタンは、マウスを乗せた行・選んだ行(行のリンクを選んだときも。キーボードで、次の Tab で行く先が見えるように)・今の画面の行に出す。マウスを乗せられない画面(スマホ)では、どの行にもいつも出す。
     「⋮」のメニューにまとめないのは、操作が2つだけで、開く手間を省けるため -->
{#snippet item(to: Route, name: string, category?: Category)}
  {@const active = route.is(to)}
  <li class="group relative" data-category={category?.id}>
    {#if category && renaming === category.id}
      <CategoryNameInput
        initial={category.name}
        onfinish={(name, byKey) => finishRename(category, name, byKey)}
      />
    {:else}
      <a
        href={route.path(to)}
        class={{ [CURRENT_ROW]: active, "pr-18": category }}
        aria-current={active ? "page" : undefined}
        title={name}
        onclick={(e) => go(e, to)}
      >
        <span class="truncate">{name}</span>
      </a>
      {#if category}
        <!-- 2つのボタンを包む枠。行(li)の直下にあるため、daisyUI の一覧(menu)が、行の項目と同じく、余白・マウスを乗せた
             ときと押したときの背景・指の形のカーソルを付ける。どちらかのボタンに乗せると、2つを包む背景まで出たため、
             余白と背景を消し、カーソルも戻す(色・カーソルは、中のボタンが自分で出す)。
             画面が古い間は、2つのボタンを止める(App.svelte の書く欄・カードと同じ理由)。行を選んで移るのは止めない。
             名前を変えている途中の入力欄は止めない(止めると入力欄から離れた扱いになり、書いた名前を保存して閉じるだけのため) -->
        <div
          class={[
            "absolute top-1/2 right-1 -translate-y-1/2 cursor-auto bg-transparent p-0",
            "group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100",
            active ? "opacity-100" : "opacity-0",
          ]}
          inert={syncStatus.outdated}
        >
          <CategoryActions
            {category}
            onrename={() => (renaming = category.id)}
            onremove={() => beforeRemove(category)}
          />
        </div>
      {/if}
    {/if}
  </li>
{/snippet}

<!-- 並びは、上から「全てのメモ → 各カテゴリ → カテゴリを足す → ゴミ箱」。ゴミ箱は画面の下に固定せず、続けて並べる。
     行の間はどれも同じにする(全てのメモとカテゴリの間を空けていないため、ゴミ箱の前だけ空けると、そろわずに見える)。
     カテゴリを足す行は、足したカテゴリが出る並びの一番下に置き、文字を薄く小さくして、カテゴリの1つに見えないようにする。
     行の高さはほかの行にそろえる(スマホで押しやすいように)。
     押すと、同じ場所が名前の入力欄に変わる -->
<!-- 背景はページと同じ色にし、右の境界に、上の列の下と同じ線を引いて分ける(場所の区切りは線にそろえる)。
     前は背景を一段濃く(base-200)していたが、ページとの差がごくわずかで(明るさ98%と100%、暗いテーマで23%と25%)、
     特に暗いテーマでは見分けられなかったため。
     幅(w-60)は、AppShell.svelte の広い画面のサイドバーの列の幅と同じにする(開け閉めで、列の幅を少しずつ変えるため)。
     読み上げの名前は、開け閉めする三本線のボタンと同じ「メニュー」にする(中は画面の行き先で、メモの一覧は main のため) -->
<nav
  aria-label="メニュー"
  class="min-h-full w-60 border-r border-line bg-base-100 p-2"
  bind:this={nav}
>
  <!-- 今の画面の行は、アプリの青を薄く塗り、文字はふつうの色にする。daisyUI の既定(neutral)は、どちらのテーマでも黒に近く、
       暗いテーマでは周りと見分けにくく、明るいテーマでは、ほかが青の中でそこだけ白黒に見えたため。
       文字を太くし、左の端に縦の線を引く(色だけで分けないように。色を見分けにくい人にも、塗りが消えるハイコントラストの表示でも分かり、
       そこで選んだときの線とも見分けられる)。ハイコントラストの表示では、daisyUI が今の画面の行を線で囲むが、
       選んだときの線と同じ形で見分けられないため、外す(forced-colors:outline-none。選んだときの線は app.css が出す) -->
  <ul
    class="menu w-full [--menu-active-bg:color-mix(in_oklab,var(--color-primary)_20%,transparent)] [--menu-active-fg:var(--color-base-content)]"
  >
    {@render item(ALL, NAMES.all)}
    {#each categories.list as category (category.id)}
      {@render item(categoryRoute(category.id), category.name, category)}
    {/each}
    <!-- カテゴリを足すのも、画面が古い間は止める。ただし、名前を書いている途中の入力欄は止めない(名前の変更と同じ理由。
         止めると入力欄から離れた扱いになり、書きかけの名前でカテゴリを足してしまうため)。
         文字は、ほかの行と同じ14px(押せる所のため、小さくしない)。
         色は控えめな文字と同じ70%(60%では、マウスを乗せた・選んだときの背景の上で比が4.4しかなかった) -->
    <li inert={syncStatus.outdated && !adding}>
      {#if adding}
        <AddCategory onclose={finishAdd} {onnavigate} />
      {:else}
        <button
          type="button"
          class="text-sm leading-5 text-base-content/70"
          onclick={() => (adding = true)}
          bind:this={addButton}
        >
          <Icon size="sm">
            <path d="M12 5v14M5 12h14" />
          </Icon>
          カテゴリを追加
        </button>
      {/if}
    </li>
    {@render item(TRASH, NAMES.trash)}
  </ul>
</nav>
