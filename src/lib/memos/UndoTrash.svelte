<script lang="ts">
  import LiveRegion, { NOTICE_WITH_BUTTON } from "../ui/LiveRegion.svelte";
  import { tick } from "svelte";
  import { memoName } from "./card/memo-name";
  import { announce } from "../ui/Announcer.svelte";
  import { memos } from "./memos.svelte";
  import {
    focusCard,
    focusNeighbor,
    focusNeighborRowIfLost,
    rememberCardNeighbor,
  } from "./card-list-focus";

  // actionsCovered: 「元に戻す」がサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)
  let { actionsCovered = false }: { actionsCovered?: boolean } = $props();

  // 入れたメモ。間違えて押したときに、戻すものか分かるように、知らせに名前を出す(カードはもう消えていて、見て確かめられないため)。
  // 知らせを出している間は、いつもゴミ箱にある(戻した・消されたら、知らせも消える。memos.svelte.ts)。名前のない文は、型の上で要るだけ
  const trashedMemo = $derived(memos.trashed.find((memo) => memo.id === memos.justTrashed));

  // 押したら戻し、戻したカードを選ぶ(押したボタンは消えるため)。pressed は、押して消えるか(そのときは、隣を選ばない)。
  // ゴミ箱の画面で押したら、戻したカードはゴミ箱から消えて選べないため、その隣を選ぶ(ゴミ箱のカードの復元と同じ)
  let pressed = false;
  async function undo() {
    pressed = true;
    const id = memos.justTrashed;
    if (id) rememberCardNeighbor(id);
    memos.undoTrash();
    // 選び直すカードだけでは、戻ったか読み上げでは分からないため(ゴミ箱の画面では、選ぶのは隣のカード)。
    // どのメモかは、消えた知らせで読んだばかりのため、入れない
    announce("ゴミ箱から戻しました。");
    await tick();
    if (id && !focusCard(id)) focusNeighbor();
  }

  // 選んでいる間・マウスを乗せている間は、消えるまでの時間を止める。両方から離れたら、数え直す
  const held = { focused: false, hovered: false };
  function setHeld(by: keyof typeof held, value: boolean) {
    held[by] = value;
    if (held.focused || held.hovered) memos.holdUndo();
    else memos.releaseUndo();
  }

  // 知らせが消えたら(押した・時間が過ぎた・続けて入れて出し直した)、乗せている・選んでいる印を戻す。
  // 消えた要素からは、マウスが離れた・選択が外れたの知らせが来ないため。残すと、次の知らせの時間が止まったままになる
  function forgetHeld() {
    held.focused = false;
    held.hovered = false;
  }

  // 「元に戻す」を選んだまま、押さずに知らせが消えるなら(ほかの端末・タブで戻された・消された)、
  // 削除したカードの隣の行を選ぶ(消えたボタンから、選択がページの頭に落ちないように)。選んでいたかは、消す前(画面を書き換える前)に確かめる。
  // 続けて入れて出し直すときは、新しい「元に戻す」を選ぶため、何もしない
  let button = $state<HTMLButtonElement>();
  $effect.pre(() => {
    if (memos.justTrashed !== null) return;
    if (!pressed && button && document.activeElement === button) focusNeighborRowIfLost();
    pressed = false;
  });

  // Esc で離れたら、削除したカードの隣を選ぶ(戻さないと決めたものとする)
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    focusNeighbor();
  }
</script>

<!-- ゴミ箱に入れた直後だけ、画面の下に重ねて出す(重ねる囲みは Notices.svelte)。押せばゴミ箱から戻す(数秒で消える。その後もゴミ箱から戻せる)。
     続けて入れたときは、メモごとに出し直し、新しく入れたことが分かるようにする(ここで戻せるのは直前の1つだけ)。
     動きを減らす設定の端末では、動かさずに出す。出し直すのは囲みの中の知らせで、読み上げの囲みは置いたままにする。
     出たら「元に戻す」を選ぶ(削除したカードのボタンは消えるため。キーボードでも、すぐ戻せるように。card-list-focus.ts)。
     指で触る端末(スマホ)では、「元に戻す」を指で押す高さにする(app.css の touch) -->
<LiveRegion shown={memos.justTrashed !== null}>
  {#key memos.justTrashed}
    <!-- マウスを乗せている間は、消えるまでの時間を止めるだけで、操作ではない(操作は「元に戻す」のボタン) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={NOTICE_WITH_BUTTON}
      onmouseenter={() => setHeld("hovered", true)}
      onmouseleave={() => setHeld("hovered", false)}
      {@attach () => forgetHeld}
    >
      <span class="wrap-anywhere">
        {trashedMemo ? `${memoName(trashedMemo)}を` : ""}ゴミ箱に移動しました。
      </span>
      <button
        class="btn btn-sm button-frame not-pointer-fine:h-touch"
        type="button"
        tabindex={actionsCovered ? -1 : undefined}
        onclick={undo}
        onfocus={() => setHeld("focused", true)}
        onblur={() => setHeld("focused", false)}
        {onkeydown}
        bind:this={button}
        {@attach (element) => element.focus({ preventScroll: true })}
      >
        元に戻す
      </button>
    </div>
  {/key}
</LiveRegion>
