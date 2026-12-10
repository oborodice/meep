<script lang="ts">
  import { onMount } from "svelte";
  import { openBackLayer } from "../../nav/back-layer";
  import { Swipe } from "./swipe.svelte";
  import ViewerBlobImage from "./ViewerBlobImage.svelte";
  import ViewerImage from "./ViewerImage.svelte";
  import type { ViewerItem } from "./viewer.svelte";

  // 画像を画面いっぱいに大きく出す。前へ・次へ(矢印キー・左右に払うのでも)で移り、閉じる・Esc・スマホの「戻る」で閉じる。
  // 閉じたら onclose を呼ぶ(呼んだ側が、この画面を消す)
  let {
    items,
    start,
    onclose,
  }: { items: readonly ViewerItem[]; start: number; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let index = $state(start);
  let dialog: HTMLDialogElement;
  let layer: ReturnType<typeof openBackLayer> | undefined;

  // どの閉じ方(閉じるボタン・Esc・スマホの「戻る」)も、dialog を閉じ、閉じた知らせ(close)で片付ける。
  // 消す前に dialog を閉じるのは、開いたまま消すと、選択が開く前の場所に戻らず、ページ全体に落ちるため
  onMount(() => {
    dialog.showModal();
    // 「戻る」で印が戻ったら、dialog を閉じる(印はもう戻っているため、close では戻さない)
    layer = openBackLayer(() => dialog.close());
    // 閉じずに消えるのは、画面ごと切り替わるとき(ログイン画面になった等)だけのため、選択は戻さない
    return () => layer?.dispose();
  });

  // dialog が閉じたら、履歴の印を戻し(「戻る」で閉じたときは、もう戻っている)、呼んだ側に知らせる
  function onDialogClose() {
    layer?.dispose();
    onclose();
  }

  function move(step: number) {
    index = Math.min(Math.max(index + step, 0), items.length - 1);
  }

  const swipe = new Swipe({
    canMove: (step) => index + step >= 0 && index + step < items.length,
    onswipe: move,
  });

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "ArrowLeft") move(-1);
    else if (e.key === "ArrowRight") move(1);
  }
</script>

<!-- 画面いっぱいに出す(dialog の既定の大きさの上限と余白を外す) -->
<dialog
  class="m-0 h-dvh max-h-none w-dvw max-w-none bg-black/90 p-0 text-white"
  aria-label="画像を大きく見る"
  bind:this={dialog}
  onclose={onDialogClose}
  {onkeydown}
>
  <div class="relative size-full">
    <!-- 払う所は、画面いっぱい(ボタンは、この上に重ねる)。払っている間は指に付いて動き、離したら動いて戻る -->
    <div
      class={[
        "flex size-full items-center justify-center p-12",
        !swipe.dragging && "transition-transform",
      ]}
      style:transform="translateX({swipe.offset}px)"
      {@attach swipe.attach}
    >
      <!-- 1枚ごとに作り直す(読み込み・URL を、その画像の間だけ持つため) -->
      {#key index}
        {@const item = items[index]}
        {#if "id" in item}
          <ViewerImage id={item.id} label="画像{index + 1}" />
        {:else}
          <ViewerBlobImage blob={item.blob} label="画像{index + 1}" />
        {/if}
      {/key}
    </div>
    <p class="absolute top-4 left-4 text-sm">{index + 1} / {items.length}</p>
    <button
      class="btn btn-circle absolute top-2 right-2"
      type="button"
      aria-label="閉じる"
      onclick={() => dialog.close()}
    >
      ×
    </button>
    {#if items.length > 1}
      <button
        class="btn btn-circle absolute left-2"
        type="button"
        aria-label="前の画像"
        disabled={index === 0}
        onclick={() => move(-1)}
      >
        ‹
      </button>
      <button
        class="btn btn-circle absolute right-2"
        type="button"
        aria-label="次の画像"
        disabled={index === items.length - 1}
        onclick={() => move(1)}
      >
        ›
      </button>
    {/if}
  </div>
</dialog>
