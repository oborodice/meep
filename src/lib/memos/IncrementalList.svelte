<script module lang="ts">
  // 最初に出す件数と、1回に足す件数(仮の値。実機で重さを見て決め直す)
  export const STEP = 50;
</script>

<script lang="ts" generics="T extends { id: string }">
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import { contentStart, focusFirst, nextOrPrevious } from "../focus/lost-focus";
  import { reservedTop } from "../focus/scroll-padding";
  import { keepPlace, placeToRestore, type Place } from "../nav/kept-place";
  import { observeNear } from "../near";
  import { rowInUse, topInView, topRow } from "./rows-in-view";

  // 長い一覧を、少しずつ描画する(一度に全部カードにすると、件数が多いときに開くのが重くなるため。600枚で数秒かかった)。
  // 最初は STEP 件だけ出し、一覧の下に置いた印が画面に近づいたら、次の STEP 件を足す。
  // データは全部手元にあり、絞るのは描画だけ(読み込み・同期は変わらない)。画面ごとに作られ、画面を移ると最初の件数に戻る。
  // 戻る・進む・読み込み直しでは、前に見ていたカードから見せる(kept-place.ts)。そのときも、出すのはその前後の STEP 件だけにし、
  // 上は、下と同じく、近づいたら足す(上から全部出すと、奥にいたほど戻るのが遅くなるため)。
  // items: 並べるもの(並べる順)。item: 1件の出し方。
  // arrivals: ほかの端末・タブの変更を出した回数。items と一緒に増えたら、使っている行を動かさない(holdRowInUse)
  let {
    items,
    item,
    arrivals = 0,
  }: { items: readonly T[]; item: Snippet<[T]>; arrivals?: number } = $props();

  // 前に見ていた所。そのカードがもうなければ、今その番号にあるもの(なければ最後)にする
  const restored = untrack(() => {
    const place = placeToRestore();
    if (!place) return undefined;
    const found = items.findIndex(({ id }) => id === place.id);
    const index = found === -1 ? Math.min(place.index, items.length - 1) : found;
    return { index, top: place.top };
  });

  // 出している範囲(first 番目から last 番目の手前まで)。頭から出している間は、ここで並べるものを変えても、そのまま。
  // 奥から見せている間と、ほかからの変更では、出しているカードに合わせてずらす(followRows)
  let first = $state(restored ? Math.max(0, restored.index - STEP / 2) : 0);
  let last = $state(untrack(() => first) + STEP);
  // 並べるものが first より減ったら(ほかの端末でまとめて消された等)、残りの最後の方を出す
  const shown = $derived.by(() => {
    const start = Math.min(first, Math.max(0, items.length - STEP / 2));
    return { start, rows: items.slice(start, last) };
  });

  let list: HTMLUListElement;

  // 画面の上から top(px)の所に、上の端が来るようにする行
  type Target = { row: Element | undefined; top: number };

  // 今見ている所。ページの頭にいれば、なし
  function placeInView(): Place | undefined {
    const row = scrollY > 0 && topRow(list);
    if (!row) return undefined;
    const index = shown.start + [...list.children].indexOf(row);
    return { id: items[index].id, index, top: row.getBoundingClientRect().top };
  }

  // 並べ終えて、カードの高さが決まってから(長い本文は、並べた後に折りたたむ)、描かれる前に、行の上の端が top に来るようスクロールする。
  // ブラウザが自分で合わせていれば(scroll anchoring。Safari は 27 から)、残りは0で、動かさない
  async function scrollBack(find: () => Target): Promise<void> {
    await tick();
    // 並べ終える前に、ほかの画面に移った
    if (!list) return;
    const distance = distanceTo(find());
    // 動かさなくてよければ、呼ばない(0でも、進んでいる途中のスクロールが止まるため)
    if (distance !== 0) scrollBy(0, distance);
  }

  // 行の上の端を top にするまで、あとどれだけスクロールするか(px)
  const distanceTo = ({ row, top }: Target) =>
    // 多く届いて、一番上のものに替えたときは、その行はもうない
    row?.isConnected ? row.getBoundingClientRect().top - top : 0;

  // 前に見ていたカードを、同じ高さに見せる。
  // 下に出した分より画面が縦に長いと、そこまでスクロールできないため、描かれる前に、届くまで下に足す
  async function showRestored({ index, top }: { index: number; top: number }) {
    const find = () => {
      const row = list.children[index - shown.start];
      // 全文を出して読み進めていたカードは、折りたたんで並べ直すため、同じ高さに出すと画面の上に隠れる。そのときは、カードの頭から見せる
      const hides = top + row.getBoundingClientRect().height <= reservedTop();
      return { row, top: hides ? reservedTop() : top };
    };
    await scrollBack(find);
    while (list && last < items.length && distanceTo(find()) >= 1) {
      last += STEP;
      await scrollBack(find);
    }
  }

  onMount(() => {
    if (restored) void showRestored(restored);
    return keepPlace(placeInView);
  });

  // 間を足さずに、一番上のものを出す。
  // 行の中を選んでいれば、その行は消えるため、見出しを選ぶ。ただし、出していた一番上の行を選んでいて、
  // そこに書いているのでなければ、中身の最初の所(contentStart)を選び直す(「メモへ移動」は、一番上の行を選び、それでここに来るため)。
  // 画像を縮めている途中のカードがあれば、間を全部足して残す(消せない理由は、MemoCard.svelte の data-resizing。遅くても、めったにない)
  function showTop() {
    if (list.querySelector("[data-resizing]")) {
      first = 0;
      return;
    }
    const active = document.activeElement;
    const writing = active instanceof HTMLTextAreaElement && !active.readOnly;
    const skippedToFirst = !writing && list.firstElementChild?.contains(active);
    if (list.contains(active)) {
      // 変換中の欄から離れると、ブラウザがその欄までスクロールするため、元の所に戻す
      const y = scrollY;
      focusFirst();
      scrollTo(0, y);
    }
    [first, last] = [0, STEP];
    if (skippedToFirst) void tick().then(() => focusFirst(contentStart()));
  }

  // 上に足す。見ている行は動かさない。一覧の上の端まで見えていれば(ページの頭まで一度に戻った等)、一番上のものを出す
  function showAbove() {
    if (topInView(list)) {
      showTop();
      return;
    }
    const row = topRow(list);
    const top = row?.getBoundingClientRect().top ?? 0;
    first = Math.max(0, shown.start - STEP);
    void scrollBack(() => ({ row, top }));
  }

  // キーでページの頭へ戻るとき(Home。Mac は Cmd+↑ も)は、先に一番上のものを出す。ブラウザは少しずつ動かして戻るため、
  // 途中で上に足すと、そこで止まる。
  // ページを動かすキーでないときは、何もしない(欄の中・重ねて出した画面(dialog)・それだけでスクロールするサイドバー(nav)を選んでいる間と、
  // サインイン画面が出て、一覧を隠している間)
  function onkeydown(e: KeyboardEvent) {
    if (first === 0 || !(e.key === "Home" || (e.metaKey && e.key === "ArrowUp"))) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select, dialog, nav"))
      return;
    if (list.closest("[hidden]")) return;
    showTop();
    // 途中の所を通らないように、すぐ頭へ動かす(替えたばかりの一覧の終わりの方に止まると、下に足し始める)
    scrollTo(0, 0);
  }

  // 今画面にある行に並べたもの(書き換える前に、行がどれのものかを知るため)
  let drawn = untrack(() => shown);
  $effect(() => {
    drawn = shown;
  });

  // 消すと失うもののある行の、items の中の番号。now は、今出している行のもの(もうなければ undefined)。
  // 選んでいる所のある行(それが消えるなら、代わりに選ぶ隣の行。refocusRemovedRow)と、
  // 画像を縮めている途中の行(消せない理由は、MemoCard.svelte の data-resizing)
  function neededRows(now: readonly (number | undefined)[]): number[] {
    const rows = [...list.children];
    const isLeft = (i: number | undefined) => i !== undefined;
    const focused = rows.findIndex((row) => row.contains(document.activeElement));
    const kept =
      now[focused] ?? (focused === -1 ? undefined : nextOrPrevious(now, focused, isLeft));
    const resizing = now.filter((_, n) => rows[n].querySelector("[data-resizing]"));
    return [kept, ...resizing].filter((i) => i !== undefined);
  }

  // 上や間のものが増減しても、出しているカードが範囲から外れて消えないように、範囲をずらす(書いている途中かもしれない)。
  // 使っている行がなければ、消えた分は、上に足さない(足したカードの高さの分だけ、見ている所が動くため)。
  // 間に多く入ったら、全部は並べず、使っている行(used。drawn の何番目か)と、消すと失うもののある行の前後だけにする。
  // 画面を書き換える前に呼ぶ
  function followRows(used?: number) {
    const positions = new Map(items.map(({ id }, i) => [id, i]));
    const now = drawn.rows.map(({ id }) => positions.get(id));
    const rest = now.filter((i) => i !== undefined);
    if (rest.length === 0) return;
    const needed = neededRows(now);
    let start = Math.min(...rest);
    let end = Math.max(...rest) + 1;
    // 消せない範囲
    const around = [...needed, (used === undefined ? undefined : now[used]) ?? start];
    const from = Math.min(...around) - STEP / 2;
    const to = Math.max(...around) + STEP / 2;
    if (end - start > drawn.rows.length + STEP) {
      start = Math.max(start, from);
      end = Math.min(end, to);
    }
    if (drawn.start === 0) {
      // 頭から出しているときは、届いた分も並べる。多ければ、一覧の上の端が見えているなら、一番上のものを出す。
      // 見えていなければ、間を全部は並べない(上に少し並べておき、上の端がまた見えて、一番上のものに替わらないようにする)
      if (start > STEP && topInView(list) && needed.length === 0) return;
      start = start > STEP ? start - STEP / 2 : 0;
    }
    // 少しずつ何度も届いても、並べる数が増え続けないように、増えた分だけ、消せない範囲の外を外す。
    // 上から外す(下を先に外すと、使っている行の下が短くなり、縦に長い画面では、下の印が近づいて足し続けるため)。
    // 使っている行がなければ、上は外さない(一覧の上の端が見えていると、一番上のものに替わるため。showTop)。
    const most = Math.max(drawn.rows.length, STEP * 2);
    if (used !== undefined) {
      const seen = [...list.children].indexOf(topRow(list)!);
      // その行も消えるなら、使っている行から、間にあった行の数だけ上
      const top = now[seen] ?? now[used]! - (used - seen);
      start = Math.max(start, Math.min(end - most, from));
      // 使っている行が画面の下の方にあっても、上のものがまとめて消えても、見えている一番上の行の上に少し並べておく(一覧の上の端が見えて、一番上のものに替わらないように)
      start = Math.min(start, Math.max(0, top - STEP / 5));
    }
    end = Math.min(end, Math.max(start + most, to));
    first = start;
    // 下のものが消えても、出す数は減らさない(ページが短くなると、ブラウザがスクロールの位置を戻し、見ている所が動く)
    last = Math.max(start + STEP, start + drawn.rows.length, end);
  }

  // ほかからの変更で、使っている行が動かないようにする(読んでいる・書いている所がずれ、押そうとしたボタンが別のカードのものに替わるため)。
  // その行が消えるなら、下の行のうち、残る一番上のもので合わせる。画面を書き換える前に呼ぶ
  function holdRowInUse() {
    const rows = [...list.children];
    const inUse = rowInUse(list);
    const ids = new Set(items.map(({ id }) => id));
    const used = inUse
      ? drawn.rows.findIndex(({ id }, i) => i >= rows.indexOf(inUse) && ids.has(id))
      : -1;
    if (!inUse || used === -1) {
      followRows();
      return;
    }
    followRows(used);
    const row = rows[used];
    // 見えている行が全て消えて、残るのが画面より下の行なら、消えた行の所に出す(下のままでは、上に並べた分が足りず、一覧の頭まで戻るため)。
    // 消えた行の頭が画面の上に隠れていたら、上の列の下に出す
    const rowTop = row.getBoundingClientRect().top;
    const top =
      rowTop < innerHeight ? rowTop : Math.max(reservedTop(), inUse.getBoundingClientRect().top);
    void scrollBack(() => ({ row, top }));
  }

  let arrivalsDrawn = untrack(() => arrivals);
  $effect.pre(() => {
    // 上が増減していなければ、何もしない(1文字打つたびに、ここに来るため)
    const moved = items[drawn.start]?.id !== drawn.rows[0]?.id;
    if (arrivals !== arrivalsDrawn) {
      arrivalsDrawn = arrivals;
      untrack(holdRowInUse);
    } else if (moved && untrack(() => first) > 0) untrack(followRows);
  });

  // 一覧の上・下の印を見張る。印が画面の端から1画面分の所まで来たら、続きを足す。
  // 足すたびに見張り直す(始めた時点で印がまだ近ければ、続けて足す)
  function watchAbove(element: Element) {
    void first;
    return observeNear(element, "100% 0px 0px 0px", showAbove);
  }
  function watchBelow(element: Element) {
    void last;
    return observeNear(element, "0px 0px 100% 0px", () => (last += STEP));
  }
</script>

<svelte:window {onkeydown} />

{#if first > 0}
  <div {@attach watchAbove}></div>
{/if}
<!-- 行は、プログラムからだけ選べる(Tab ではたどらない)。スマホで、キーボードを出さずにカードを選ぶため(追加したカード・「完了」を押したカード・
     消えたカードの隣等。card-list-focus.ts)。書いていたカードがほかで消されたときは、打ち続けたキーで隣のメモを書き換えないよう、PC でも行を選ぶ。
     キーボードで来たときの外側の線が、カードの角に沿うよう、行の角もカードと同じに丸める -->
<ul class="space-y-2" bind:this={list}>
  {#each shown.rows as entry (entry.id)}
    <li class="rounded-box" tabindex="-1">{@render item(entry)}</li>
  {/each}
</ul>
{#if items.length > last}
  <div {@attach watchBelow}></div>
{/if}
