<script lang="ts">
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import type { Snippet } from "svelte";
  import IconButton from "../../ui/IconButton.svelte";

  // 上の列の右に置く、設定のメニュー(歯車)。押すと下に開き、中に children(テーマ・サインアウト等)を出す。
  // ブラウザのポップオーバー(popover)で開け閉めし、外を押す・Esc で閉じる
  let { children }: { children: Snippet } = $props();

  const id = $props.id();
  // 開くメニューを、歯車のボタンの下に付ける(CSS のアンカー)。名前はこの部品ごとに分ける
  const anchor = `--settings-${id}`;
  // メニューを開いているか(開いている間は、歯車に薄い背景を付けたままにする)
  let open = $state(false);
  let gear = $state<HTMLButtonElement>();
  let menu: HTMLElement;

  // 開いている間に、選択がメニューと歯車の外へ移ったら閉じる(開いたままだと、移った先を覆って隠すことがあるため)。
  // メニューの中から Tab で出たときだけでなく、外を選んだまま開いたときも、次に移った所で閉じる。
  // 中の確かめの画面(メニューの中にある)へ移ったときは閉じない。
  // 選べない所を押したとき(選択はページの頭へ移る)は、focusin が来ないため、ここでは閉じない(メニューの外なら、ブラウザが閉じる)
  // 開いているかは、知らせ(toggle)を待たずにその場で見る。知らせは後から届くため、開き直した直後に Tab で移ると見逃す
  $effect(() => {
    const onfocusin = (e: FocusEvent) => {
      const to = e.target;
      if (!menu.matches(":popover-open")) return;
      if (to instanceof Node && to !== gear && !menu.contains(to)) menu.hidePopover();
    };
    document.addEventListener("focusin", onfocusin);
    return () => document.removeEventListener("focusin", onfocusin);
  });

  // 中を選んだまま閉じるなら、歯車を選ぶ。カードの画像は、押しても選択が移らない(keep-focus.ts)ため、
  // 中を選んだままメニューが閉じ、画像を大きく見る画面を閉じたときに、選択がページの頭に落ちるため。
  // 歯車は、いつも見えている上の列にある。それでもブラウザは一覧を動かすため、preventScroll で止める
  function onbeforetoggle() {
    if (menu.contains(document.activeElement)) gear?.focus({ preventScroll: true });
  }
</script>

<!-- 開いている間は、マウスを乗せたときと同じ薄い背景を付けたままにする(どのボタンで開いたメニューかが分かるように) -->
<IconButton
  icon={SettingsIcon}
  label="設定"
  size="md"
  class={[open && "[--btn-bg:color-mix(in_oklab,currentColor_10%,transparent)]"]}
  popovertarget={id}
  style="anchor-name: {anchor}"
  bind:element={gear}
/>

<!-- 右の端に置くため、ボタンの右端にそろえて左へ広げる。ページと見分けられるよう、枠の線を引く。
     中身の間は、中の囲みで、並べた要素どうしの間として空ける(最後のもの以外の各要素の下に余白を付ける形は、
     後ろに画面に出ない要素(サインアウトの確かめの dialog)が続くと、見えている最後の行の下にも余白を付け、
     下の余白が広く見えたため。要素どうしの間は、画面に固定して出す dialog には付かない)。
     メニューそのものを並べる囲みにしないのは、閉じた popover を隠す display を上書きし、閉じている間も出てしまうため。
     文字が大きい・画面が低いときに、サインアウトできなかった知らせの終わりが画面の下に出て読めなくならないよう、歯車の下に残る高さまでにし、中をスクロールさせる。
     読み上げで、どこからどこまでが設定のメニューかが分かるよう、まとまり(group)にして名前を付ける -->
<div
  {id}
  popover
  role="group"
  aria-label="設定"
  class="dropdown dropdown-end max-h-full rounded-box border border-line bg-base-100 p-3 shadow-lg"
  style:position-anchor={anchor}
  {onbeforetoggle}
  ontoggle={(e) => (open = e.newState === "open")}
  bind:this={menu}
>
  <div class="flex flex-col gap-2">
    {@render children()}
  </div>
</div>
