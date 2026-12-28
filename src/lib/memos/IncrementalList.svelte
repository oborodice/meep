<script module lang="ts">
  // 最初に出す件数と、1回に足す件数(仮の値。実機で重さを見て決め直す)
  export const STEP = 50;
</script>

<script lang="ts" generics="T extends { id: string }">
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import { contentStart, focusFirst } from "../focus/lost-focus";
  import { reservedTop } from "../focus/scroll-padding";
  import { keepPlace, placeToRestore, type Place } from "../nav/kept-place";
  import { observeNear } from "../near";

  // 長い一覧を、少しずつ描画する(一度に全部カードにすると、件数が多いときに開くのが重くなるため。600枚で数秒かかった)。
  // 最初は STEP 件だけ出し、一覧の下に置いた印が画面に近づいたら、次の STEP 件を足す。
  // データは全部手元にあり、絞るのは描画だけ(読み込み・同期は変わらない)。画面ごとに作られ、画面を移ると最初の件数に戻る。
  // 戻る・進む・読み込み直しでは、前に見ていたカードから見せる(kept-place.ts)。そのときも、出すのはその前後の STEP 件だけにし、
  // 上は、下と同じく、近づいたら足す(上から全部出すと、奥にいたほど戻るのが遅くなるため)。
  // items: 並べるもの(並べる順)。item: 1件の出し方
  let { items, item }: { items: readonly T[]; item: Snippet<[T]> } = $props();

  // 前に見ていた所。そのカードがもうなければ、今その番号にあるもの(なければ最後)にする
  const restored = untrack(() => {
    const place = placeToRestore();
    if (!place) return undefined;
    const found = items.findIndex(({ id }) => id === place.id);
    const index = found === -1 ? Math.min(place.index, items.length - 1) : found;
    return { index, top: place.top };
  });

  // 出している範囲(first 番目から last 番目の手前まで)。頭から出している間は、並べるものが変わっても(書いた・受け取った)、そのまま。
  // 奥から見せている間は、出しているカードに合わせてずらす(followRows)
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

  // 上の列の裏から出ている、一番上の行
  function topRow(): Element | undefined {
    const hidden = reservedTop();
    return [...list.children].find((row) => row.getBoundingClientRect().bottom > hidden);
  }

  // 今見ている所。ページの頭にいれば、なし
  function placeInView(): Place | undefined {
    const row = scrollY > 0 && topRow();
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
    scrollBy(0, distanceTo(find()));
  }

  // 行の上の端を top にするまで、あとどれだけスクロールするか(px)
  const distanceTo = ({ row, top }: Target) => (row ? row.getBoundingClientRect().top - top : 0);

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
  // 画像を縮めている途中のカードがあれば、消すと画像が付かないまま失われるため、間を全部足して残す(遅くても、めったにない)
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
    if (list.getBoundingClientRect().top > reservedTop()) {
      showTop();
      return;
    }
    const row = topRow();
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

  // 奥のカードから見せている間、上のものが増減しても、出しているカードが範囲から外れて消えないように、範囲をずらす(書いている途中かもしれない)。
  // 出しているうち、残る一番上のものから出す(消えた分を上に足すと、足したカードの高さの分だけ、見ている所が動く)。画面を書き換える前に呼ぶ
  function followRows() {
    for (const [i, { id }] of drawn.rows.entries()) {
      const index = items.findIndex((entry) => entry.id === id);
      if (index === -1) continue;
      first = index;
      last = index + Math.max(STEP, drawn.rows.length - i);
      return;
    }
  }

  $effect.pre(() => {
    // 上が増減していなければ、何もしない(1文字打つたびに、ここに来るため)
    const moved = items[drawn.start]?.id !== drawn.rows[0]?.id;
    if (moved && untrack(() => first) > 0) untrack(followRows);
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
