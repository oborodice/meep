<script lang="ts">
  import LiveRegion, { NOTICE_ENTER } from "../LiveRegion.svelte";
  import { tick } from "svelte";
  import { memos } from "./memos.svelte";
  import { focusCard, focusNeighbor } from "./trash-focus";

  // 押したら戻し、戻したカードを選ぶ(押したボタンは消えるため)
  async function undo() {
    const id = memos.justTrashed;
    memos.undoTrash();
    await tick();
    if (id) focusCard(id);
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
     出たら「元に戻す」を選ぶ(削除したカードのボタンは消えるため。キーボードでも、すぐ戻せるように。trash-focus.ts) -->
<LiveRegion shown={memos.justTrashed !== null}>
  {#key memos.justTrashed}
    <!-- マウスを乗せている間は、消えるまでの時間を止めるだけで、操作ではない(操作は「元に戻す」のボタン) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={["alert", NOTICE_ENTER]}
      onmouseenter={() => setHeld("hovered", true)}
      onmouseleave={() => setHeld("hovered", false)}
      {@attach () => forgetHeld}
    >
      <span>ゴミ箱に移動しました。</span>
      <button
        class="btn btn-sm"
        type="button"
        onclick={undo}
        onfocus={() => setHeld("focused", true)}
        onblur={() => setHeld("focused", false)}
        {onkeydown}
        {@attach (button) => button.focus({ preventScroll: true })}
      >
        元に戻す
      </button>
    </div>
  {/key}
</LiveRegion>
