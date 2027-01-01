<script lang="ts">
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import UndoNotice, { focusRedrawn } from "../../ui/UndoNotice.svelte";
  import { tick } from "svelte";
  import { isImeKey } from "../../ime";
  import { memoName } from "../card/memo-name";
  import { announceRestored } from "../card/TrashCard.svelte";
  import { announce } from "../../ui/Announcer.svelte";
  import { memos } from "../memos.svelte";
  import {
    focusCard,
    focusNeighbor,
    focusNeighborRowIfLost,
    rememberCardNeighbor,
  } from "../card-list-focus";

  // actionsCovered: 「元に戻す」がサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)
  let { actionsCovered = false }: { actionsCovered?: boolean } = $props();

  // 入れたメモ。間違えて押したときに、戻すものか分かるように、知らせに名前を出す(カードはもう消えていて、見て確かめられないため)。
  // 知らせを出している間は、いつもゴミ箱にある(戻した・消されたら、知らせも消える。memos.svelte.ts)。名前のない文は、型の上で要るだけ
  const trashedMemo = $derived(memos.trashed.find((memo) => memo.id === memos.justTrashed));
  const name = $derived(trashedMemo && memoName(trashedMemo));

  // 押したら戻し、戻したカードを選ぶ(押したボタンは消えるため)。pressed は、押して消えるか(そのときは、隣を選ばない)。
  // ゴミ箱の画面で押したら、戻したカードはゴミ箱から消えて選べないため、その隣を選ぶ(ゴミ箱のカードの復元と同じ)
  let pressed = false;
  async function undo() {
    pressed = true;
    const id = memos.justTrashed;
    // 一覧から消える前に取っておく
    const restored = name;
    if (id) rememberCardNeighbor(id);
    memos.undoTrash();
    await tick();
    const onScreen = !id || focusCard(id);
    if (!onScreen) focusNeighbor();
    if (!onScreen && restored) announceRestored(restored);
    // 選び直すカードだけでは、戻ったか読み上げでは分からないため。どのメモかは、消えた知らせで読んだばかりのため、入れない
    else announce("ゴミ箱から戻しました。");
  }

  // 「元に戻す」を選んだまま、押さずに知らせが消えるなら(ほかの端末・タブで戻された・消された)、
  // 削除したカードの隣の行を選ぶ(消えたボタンから、選択がページの頭に落ちないように)。選んでいたかは、消す前(画面を書き換える前)に確かめる。
  // 続けて入れて出し直すときは、新しい「元に戻す」を選び直す
  let button = $state<HTMLButtonElement>();
  $effect.pre(() => {
    const selected = button !== undefined && document.activeElement === button;
    if (memos.justTrashed !== null) {
      if (selected) void focusRedrawn(() => button);
      return;
    }
    if (!pressed && selected) focusNeighborRowIfLost();
    pressed = false;
  });

  // Esc で離れたら、削除したカードの隣を選ぶ(戻さないと決めたものとする)
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Escape" || isImeKey(e)) return;
    e.preventDefault();
    focusNeighbor();
  }
</script>

<!-- ゴミ箱に入れた直後だけ、画面の下に重ねて出す(重ねる囲みは Notices.svelte)。押せばゴミ箱から戻す(数秒で消える。その後もゴミ箱から戻せる)。
     続けて入れたときは、メモごとに出し直し、新しく入れたことが分かるようにする(ここで戻せるのは直前の1つだけ)。
     動きを減らす設定の端末では、動かさずに出す。出し直すのは囲みの中の知らせで、読み上げの囲みは置いたままにする。
     出たら「元に戻す」を選ぶ(削除したカードのボタンは消えるため。キーボードでも、すぐ戻せるように。card-list-focus.ts)。
     ただし、画像を外して空になったメモから離れて出たときは、離れた先を選んだままにする(memos.svelte.ts の trashEmptied)。
     data-undo-trash: 空にしたほかのカードを選んだまま押しに来ても、押し終えるまでは、そのカードから離れたとみなさない(card-focus.svelte.ts) -->
<LiveRegion shown={memos.justTrashed !== null}>
  {#key memos.justTrashed}
    <UndoNotice
      text="{name ? `${name}を` : ''}ゴミ箱に移動しました。"
      covered={actionsCovered}
      hold={memos.holdUndo}
      release={memos.releaseUndo}
      holdWhileTyping={!memos.undoTakesFocus}
      onclick={undo}
      {onkeydown}
      bind:button
      data-undo-trash
      {@attach (element) => {
        if (memos.undoTakesFocus) element.focus({ preventScroll: true });
      }}
    />
  {/key}
</LiveRegion>
