<script module lang="ts">
  import { tick } from "svelte";

  // 出している知らせの「元に戻す」
  let button = $state<HTMLButtonElement>();
  // 「元に戻す」を選ぶ前に選んでいた所。WeakRef にするのは、離れた一覧をメモリに残さないように(card-list-focus.ts の neighbor と同じ)
  let before: WeakRef<HTMLElement> | null = null;

  // キーボードで画像を外したら、「元に戻す」を選ぶ(メモを削除したときと同じ。画面の終わりにあり、消えるまでに Tab ではたどり着けないため)。
  // マウス・指で外したときは、選んでいる所(本文等)から離れない
  export async function focusUndoRemove(): Promise<void> {
    await tick();
    const active = document.activeElement as HTMLElement | null;
    before = active && new WeakRef(active);
    button?.focus({ preventScroll: true });
  }
</script>

<script lang="ts">
  import { tryFocus } from "../../focus/lost-focus";
  import { announce } from "../../ui/Announcer.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import UndoNotice, { focusRedrawn } from "../../ui/UndoNotice.svelte";
  import { findById } from "../../by-id";
  import { isImeKey } from "../../ime";
  import { memoName } from "../card/memo-name";
  import {
    focusCardImage,
    focusCardRow,
    focusCardRowOrNeighborIfLost,
    hasCard,
  } from "../card-list-focus";
  import { memos } from "../memos.svelte";

  // actionsCovered: 「元に戻す」がサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)
  let { actionsCovered = false }: { actionsCovered?: boolean } = $props();

  const removed = $derived(memos.removedImages);
  // 1枚なら枚数を言わない
  const images = (count: number) => (count === 1 ? "画像を" : `画像を${count}枚`);

  // 出している知らせが、どのメモの画像のものか
  let shownFor: string | undefined;

  // 画像を外したカードで打っているか。ほかのカード等で打っているなら、時間を止めない(閉じた後に出ても、どのメモの画像か分からないため)
  const typingInCard = () =>
    document.activeElement?.closest<HTMLElement>("[data-memo-id]")?.dataset.memoId === shownFor;

  // 押したら、外した画像を全て元の並びに戻す。
  // 「元に戻す」を選んでいたら、戻した画像を選ぶ(ボタンが消えるため)。画像を出していなければ(ほかの画面にいる等)、カードの行か見出し
  async function undo() {
    if (!removed) return;
    const { memoId, ids } = removed;
    const chosen = document.activeElement === button;
    // 押して消えるときは、カードの行を選ばない(下で、戻した画像を選ぶ)
    shownFor = undefined;
    memos.undoRemoveImages();
    // カードが今の画面になければ(ゴミ箱・ほかのカテゴリの画面等)、戻ったことが見て分からないため、どのメモの画像かを添えて、画面にも出す
    const elsewhere = hasCard(memoId) ? undefined : findById(memos.list, memoId);
    const whose = elsewhere ? `${memoName(elsewhere)}の` : "";
    announce(`${whose}${images(ids.length)}元に戻しました。`, { onScreen: whose !== "" });
    await tick();
    // 外した画像がなければ removedImages は null のため、ids は空でない
    if (chosen && !focusCardImage(memoId, ids[0]!)) focusCardRow(memoId);
  }

  // 「元に戻す」を選んだまま、押さずに知らせが消えるなら(ほかの端末・タブで外された・メモが消された)、カードの行、カードも消えるなら隣の行を選ぶ
  // (選択がページの頭に落ちないように。押そうとしたキーが本文に入らないよう、本文は選ばない)。消す前(画面を書き換える前)に確かめる。
  // 選んだまま出し直すなら(マウスで続けて外した・ほかの端末で一部が外された)、新しい「元に戻す」を選び直す
  $effect.pre(() => {
    const id = shownFor;
    shownFor = removed?.memoId;
    if (id === undefined || !button || document.activeElement !== button) return;
    if (removed) void focusRedrawn(() => button);
    else focusCardRowOrNeighborIfLost(id);
  });

  // Esc で離れたら、外した画像の隣の「×」等、「元に戻す」を選ぶ前の所に戻す(続けて外せるように)。
  // 前に、ほかのメモの画像を外したときの所なら使わない(マウスで外したときは、覚え直さないため)
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Escape" || isImeKey(e) || !removed) return;
    e.preventDefault();
    const { memoId } = removed;
    const place = before?.deref();
    const card = place?.closest<HTMLElement>("[data-memo-id]");
    if (card?.dataset.memoId !== memoId || !tryFocus(place)) focusCardRow(memoId);
  }
</script>

<!-- カードで画像を外した直後だけ、画面の下に重ねて出す(メモをゴミ箱に入れたときの UndoTrash.svelte と同じ見た目と時間)。
     続けて外したら、枚数を足して出し直し、まとめて元に戻す(画像には、後から戻せるゴミ箱がないため、直前の1枚だけにしない)。
     data-undo-removed: どのメモの画像か。「元に戻す」を選んでいる間は、カードから離れたとみなさない(card-focus.svelte.ts) -->
<LiveRegion shown={removed !== null}>
  {#key removed}
    <UndoNotice
      text="{images(removed?.ids.length ?? 0)}削除しました。"
      covered={actionsCovered}
      hold={memos.holdRemovedImages}
      release={memos.releaseRemovedImages}
      holdWhileTyping={typingInCard}
      onclick={undo}
      {onkeydown}
      bind:button
      data-undo-removed={removed?.memoId}
    />
  {/key}
</LiveRegion>
