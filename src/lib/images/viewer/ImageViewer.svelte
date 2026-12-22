<script lang="ts">
  import { onMount } from "svelte";
  import Icon, { CROSS } from "../../ui/Icon.svelte";
  import { emptyMessage, focusFirst } from "../../focus/lost-focus";
  import { mayFocusTextField } from "../../focus/text-field";
  import { bodyOrPicker, bodyOrRow, cardBodyOf, neighborFinder } from "../../memos/card-list-focus";
  import { openBackLayer } from "../../nav/back-layer";
  import { closeWhenOutdated } from "../../sync/close-when-outdated.svelte";
  import { tooltip } from "../../ui/tooltip";
  import ImageDownloadButton from "./ImageDownloadButton.svelte";
  import { isOnPicture } from "./picture-hit";
  import { SLOP_PX, Swipe } from "./swipe.svelte";
  import ViewerBlobImage from "./ViewerBlobImage.svelte";
  import ViewerImage from "./ViewerImage.svelte";
  import type { ViewerItem } from "./viewer.svelte";

  // 画像を画面いっぱいに大きく出す。前へ・次へ(矢印キー・左右に払うのでも)で移り、閉じる・Esc・スマホの「戻る」・絵の外を押すと閉じる。
  // 閉じたら onclose を呼ぶ(呼んだ側が、この画面を消す)
  let {
    items,
    start,
    onclose,
  }: { items: readonly ViewerItem[]; start: number; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let index = $state(start);
  // 出し終えている画像。移った先の画像を出せるようになるまでは、前の画像を出しておく(読み込む間、何もない画面が一瞬見えないように)
  // svelte-ignore state_referenced_locally
  let shown = $state(start);
  // 重ねて置く画像の番号(下が出し終えている画像、上が読み込んでいる画像)
  const stacked = $derived(shown === index ? [index] : [shown, index]);
  // 今出している画像(移った先)
  const current = $derived(items[index]);
  // 読み上げる、何枚目か(移ったときの囲みと、開いたときの説明で同じ文にする)
  const position = $derived(`${index + 1}枚目（全${items.length}枚）`);
  let dialog: HTMLDialogElement;
  const positionId = $props.id();
  let backLayer: ReturnType<typeof openBackLayer> | undefined;

  // どの閉じ方(閉じるボタン・Esc・スマホの「戻る」・絵の外を押す)も、dialog を閉じ、閉じた知らせ(close)で片付ける。
  // 消す前に dialog を閉じるのは、開いたまま消すと、選択が開く前の場所に戻らず、ページ全体に落ちるため
  onMount(() => {
    rememberOpener();
    dialog.showModal();
    // 「戻る」で印が戻ったら、dialog を閉じる(印はもう戻っているため、close では戻さない)
    backLayer = openBackLayer(() => dialog.close());
    // 閉じずに消えるのは、画面ごと切り替わるとき(サインイン画面になった等)だけのため、選択は戻さない
    return () => backLayer?.dispose();
  });

  closeWhenOutdated(() => dialog);

  // 開いた所(開くボタン・書いていた本文)が、開いている間に消えたら(ほかの端末・タブで、画像を外した・メモを消した)、閉じたときに
  // 選択が戻らないため、そのカード(書く欄)の本文、カードも消えていれば、開いたときの隣のカードの本文を選ぶ
  // (カードを消したときと同じ決まり。card-list-focus.ts。スマホで、開いた所が入力欄でなければ、
  // 本文の代わりに、同じカード(書く欄)の「画像を添付」、隣のカードは行)。
  // 閉じた後も選択は閉じた dialog の中に残るため、落ちたかは確かめない。
  // 開いたときに、どこも選んでいなかったら、何も選ばない
  let refocus = () => {};
  function rememberOpener() {
    const opener = document.activeElement;
    if (!(opener instanceof HTMLElement) || opener === document.body) return;
    const body = cardBodyOf(opener);
    const neighbor = body ? neighborFinder(body) : undefined;
    const toText = mayFocusTextField();
    refocus = () => {
      if (opener.isConnected) return;
      focusFirst(
        bodyOrPicker(body, toText),
        bodyOrRow(
          neighbor?.((other) => other.isConnected),
          toText,
        ),
        emptyMessage(),
      );
    };
  }

  // dialog が閉じたら、履歴の印を戻し(「戻る」で閉じたときは、もう戻っている)、呼んだ側に知らせる
  function onDialogClose() {
    backLayer?.dispose();
    refocus();
    onclose();
  }

  // 前(-1)・次(1)へ移れるか(端では移れない)
  function canMove(step: number): boolean {
    return index + step >= 0 && index + step < items.length;
  }

  function move(step: number) {
    if (canMove(step)) index += step;
  }

  const swipe = new Swipe({ canMove, onswipe: move });

  // 押し始めた所。払った後の離した指で閉じないよう、ほとんど動かさずに押したときだけ閉じる
  let pressedAt: { x: number; y: number } | null = null;

  // 絵の外(周りの余白)を押したら閉じる。絵の上を押しても閉じない(見ている途中で、うっかり閉じないように)
  function onclick(e: MouseEvent & { currentTarget: HTMLElement }) {
    const pressed = pressedAt;
    pressedAt = null;
    if (!pressed || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) >= SLOP_PX) return;
    const images = e.currentTarget.querySelectorAll("img");
    if ([...images].some((img) => isOnPicture(img, e.clientX, e.clientY))) return;
    dialog.close();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "ArrowLeft") move(-1);
    else if (e.key === "ArrowRight") move(1);
  }
</script>

<!-- 画面いっぱいに出す(dialog の既定の大きさの上限と余白を外す)。
     背景は後ろのページが透けるよう黒を薄く重ね(暗すぎないように)、ぼかす(後ろの文字が、何枚目かの文字や画像と重なって読みにくくならないように)。
     黒の濃さはテーマで変える(light-dark。daisyUI がテーマごとに color-scheme を決めている)。
     暗いテーマはページがもともと暗く、明るいテーマと同じ濃さでは透けて見えないため薄くする。
     明るいテーマは、薄くすると白いページの上で、白い文字(何枚目か)が読めなくなるため、これより薄くしない。
     ボタンを Tab で選んだときの線は、何枚目かの文字と同じ白にする(既定の文字の色は、明るいテーマでは黒く、暗い背景に溶けるため) -->
{#snippet moveButton(step: number, label: string, side: string, arrow: string)}
  <button
    class={["btn btn-circle absolute top-1/2 -translate-y-1/2", side]}
    type="button"
    aria-label={label}
    {@attach tooltip()}
    aria-disabled={!canMove(step)}
    onclick={() => move(step)}
  >
    <Icon size="md"><path d={arrow} /></Icon>
  </button>
{/snippet}

<!-- 後ろのぼかしは、Tailwind のぼかし専用のクラスを使わず、[] に直に書く(専用のクラスを使うと、使わない @property が多く出て CSS が大きくなるため) -->
<dialog
  class="m-0 h-dvh max-h-none w-dvw max-w-none bg-[light-dark(rgb(0_0_0/70%),rgb(0_0_0/40%))] p-0 text-white backdrop-filter-[blur(var(--blur-sm))] [&_.btn]:outline-white"
  aria-label="画像の拡大表示"
  aria-describedby={positionId}
  bind:this={dialog}
  onclose={onDialogClose}
  {onkeydown}
>
  <div class="relative size-full">
    <!-- 払う所は、画面いっぱい(ボタンは、この上に重ねる)。払っている間は指に付いて動き、離したら動いて戻る(動きを減らす設定の端末では、すぐ戻る)。
         絵の外を押すと閉じる(キーボードでは Esc で閉じられるため、押すことだけを受ける) -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class={["grid size-full p-12", !swipe.dragging && "motion-safe:transition-transform"]}
      style:transform="translateX({swipe.offset}px)"
      onpointerdown={(e) => (pressedAt = { x: e.clientX, y: e.clientY })}
      {onclick}
      {@attach swipe.attach}
    >
      <!-- 1枚ごとに作る(読み込み・URL を、その画像の間だけ持つため)。同じ所に重ね、読み込んでいる画像は、出せるまで見えなくする。
           出せたら、前の画像を消す(続けて移り、途中の画像を出す前に先へ移ったら、途中の画像は出さずに消す) -->
      {#each stacked as i (i)}
        {@const item = items[i]}
        <div class={["col-start-1 row-start-1 min-h-0 min-w-0", i !== shown && "opacity-0"]}>
          {#if "id" in item}
            <ViewerImage
              memoId={item.memoId}
              id={item.id}
              label="画像{i + 1}"
              onready={() => (shown = i)}
            />
          {:else}
            <ViewerBlobImage blob={item.blob} label="画像{i + 1}" onready={() => (shown = i)} />
          {/if}
        </div>
      {/each}
    </div>
    <!-- 何枚目か。移ったら読み上げる(読み上げの囲みは開いている間ずっと置き、中身だけが変わる)。
         見せる「n / m」は「スラッシュ」と読まれるため、読み上げには下の説明と同じ文を読ませる -->
    <p class="absolute top-4 left-4 text-sm" role="status">
      <span aria-hidden="true">{index + 1} / {items.length}</span><span class="sr-only">
        {position}
      </span>
    </p>
    <!-- 開いたときに読み上げる、何枚目か(dialog の説明。上の囲みは、移ったときにしか読まないため)。
         説明は、hidden でも読み上げ、移っても読み直さない -->
    <p id={positionId} hidden>{position}</p>
    <!-- 右上に、ダウンロードと閉じるを並べる。ダウンロードは、メモに添付した画像だけ(付ける前の画像は、元のファイルが手元にあるため)。
         開いたときは、閉じるを選ぶ(autofocus。dialog の中で最初に選ぶものを決める、HTML の決まった書き方。
         書かないと、前に並ぶダウンロードを選ぶ。読み終えるまで押せないボタンのため、閉じるのほうがよい) -->
    <div class="absolute top-2 right-2 flex gap-2">
      {#if "id" in current}
        <ImageDownloadButton memoId={current.memoId} id={current.id} />
      {/if}
      <!-- svelte-ignore a11y_autofocus -->
      <button
        class="btn btn-circle"
        type="button"
        aria-label="閉じる"
        {@attach tooltip()}
        autofocus
        onclick={() => dialog.close()}
      >
        <Icon size="md"><path d={CROSS} /></Icon>
      </button>
    </div>
    <!-- 前へ・次へは、画面の縦の真ん中の左右の端に置く(払えることが分かりにくいPCでも、移れると分かるように)。
         端では押せないと見た目と読み上げで伝え(aria-disabled。daisyUI が押せないボタンの見た目にする)、押しても何もしない(canMove で止める)。
         disabled にしないのは、押して端に着いたボタンが選べなくなり、選択がページに落ちて、矢印キーも効かなくなるため。
         押しは、押せない間もボタンで受ける(app.css の、押せないボタンの決まり)。素通りすると、後ろの、押すと閉じる所に届き、
         端のボタンを押しただけで閉じてしまうため -->
    {#if items.length > 1}
      {@render moveButton(-1, "前の画像", "left-2", "m15 18-6-6 6-6")}
      {@render moveButton(1, "次の画像", "right-2", "m9 18 6-6-6-6")}
    {/if}
  </div>
</dialog>
