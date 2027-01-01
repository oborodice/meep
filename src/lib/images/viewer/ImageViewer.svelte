<script lang="ts">
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import XIcon from "@lucide/svelte/icons/x";
  import { onMount } from "svelte";
  import type { IconDrawing } from "../../ui/Icon.svelte";
  import IconButton from "../../ui/IconButton.svelte";
  import { emptyMessage, focusFirst } from "../../focus/lost-focus";
  import { isImeKey } from "../../ime";
  import { bodyOrPicker, bodyOrRow, cardBodyOf, neighborFinder } from "../../memos/card-list-focus";
  import { openBackLayer } from "../../nav/back-layer";
  import { closeWhenOutdated } from "../../sync/close-when-outdated.svelte";
  import ImageDownloadButton from "./ImageDownloadButton.svelte";
  import { isOnPicture } from "./picture-hit";
  import { SLOP_PX, Swipe } from "./swipe.svelte";
  import ViewerBlobImage from "./ViewerBlobImage.svelte";
  import ViewerImage from "./ViewerImage.svelte";
  import type { ViewerItem } from "./viewer.svelte";

  // 画像を画面いっぱいに大きく出す。前へ・次へ(矢印キー・左右に払うのでも)で移り、閉じる・Esc・スマホの「戻る」・絵の外を押す・下に払うと閉じる。
  // 閉じたら onclose を呼ぶ(呼んだ側が、この画面を消す)
  let {
    items,
    start,
    onclose,
  }: { items: readonly ViewerItem[]; start: number; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let index = $state(start);
  // 止まっている画像。動いて移る途中は、移る前の画像
  // svelte-ignore state_referenced_locally
  let settled = $state(start);
  // 下に払って閉じる途中か(帯が下へ出ていき、画面が消えていく。終わったら閉じる)
  let leaving = $state(false);
  // 横に並べて置く画像と、その番号。今の画像と、その前後(払うと、指に付いて見えてくる。読み込みも先に始める)。
  // 動いて移る途中は、移る前の画像との間も置いておく(まだ見えている画像が消えて、何もない所が見えないように)
  const placed = $derived.by(() => {
    const first = Math.max(0, Math.min(index, settled) - 1);
    const last = Math.min(items.length - 1, Math.max(index, settled) + 1);
    return items.slice(first, last + 1).map((item, k) => ({ item, i: first + k }));
  });
  // 今出している画像(移った先)。canMove が、並びの外へは移らせない
  const current = $derived(items[index]!);
  // 読み上げる、何枚目か(移ったときの囲みと、開いたときの説明で同じ文にする)
  const position = $derived(`${index + 1}枚目（全${items.length}枚）`);
  let dialog: HTMLDialogElement;
  // 画像を横に並べた帯(払う・移ると動く)
  let strip: HTMLElement;
  const positionId = $props.id();
  let backLayer: ReturnType<typeof openBackLayer> | undefined;

  // どの閉じ方(閉じるボタン・Esc・スマホの「戻る」・絵の外を押す・下に払う)も、dialog を閉じ、閉じた知らせ(close)で片付ける。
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
  // 選択が戻らないため、そのカード(書く欄)の「画像を添付」、カードも消えていれば、開いたときの隣のカードの行、なければ空の文言、それもなければ見出しを選ぶ。
  // 本文は、端末によらず選ばない。消えたことは画面の後ろで起きて気付きにくく、元の所に戻ったつもりで押したキーが、
  // 選んだ覚えのない本文に入るため(書けるカードでは、card-list-focus.ts の followCards と同じ。
  // 読むだけのゴミ箱の本文は、followCards では選ぶことがあるが、ここでは分けずに行を選ぶ)。
  // 閉じた後も選択は閉じた dialog の中に残るため、落ちたかは確かめない。
  // 開いたときに、どこも選んでいなかったら、何も選ばない
  let refocus = () => {};
  function rememberOpener() {
    const opener = document.activeElement;
    if (!(opener instanceof HTMLElement) || opener === document.body) return;
    const body = cardBodyOf(opener);
    const neighbor = body ? neighborFinder(body) : undefined;
    refocus = () => {
      if (opener.isConnected) return;
      focusFirst(
        bodyOrPicker(body, false),
        bodyOrRow(
          neighbor?.((other) => other.isConnected),
          false,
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

  // 帯が動き終えたとき。下に払って出ていったなら閉じ、移ったなら、移った先に止まる
  function onStripStop() {
    if (leaving) dialog.close();
    else settled = index;
  }

  // 移っても・下に払っても動かなかったら(動きを減らす設定の端末)、もう止まっている。動いたら、動き終えたとき(ontransitionend)に止まる
  $effect(() => {
    // 動いたときも、次に移った・払ったことに気付けるよう、先に読んでおく
    void index;
    void leaving;
    if (strip.getAnimations().length === 0) onStripStop();
  });

  // 帯が、止まる位置(今の画像が画面の真ん中に来る所)からどれだけずれているか(px。動いて止まる途中で払い始めたときに使う)
  function displacement() {
    const { e, f } = new DOMMatrixReadOnly(getComputedStyle(strip).transform);
    return { x: e + index * strip.clientWidth, y: f };
  }

  const swipe = new Swipe({
    canMove,
    onswipe: move,
    onswipedown: () => (leaving = true),
    displacement,
  });

  // 指に付いて動かしている間は、遅れないよう、動きを付けない
  const motion = $derived(
    !swipe.dragging &&
      "motion-safe:transition-[transform,opacity,background-color,backdrop-filter] motion-safe:duration-250",
  );

  // 押し始めた所。払った後の離した指で閉じないよう、ほとんど動かさずに押したときだけ閉じる
  let pressedAt: { x: number; y: number } | null = null;
  // 動かしたら、始めの所まで戻してから離しても閉じない(払うのをやめただけのため。払いとみなさない、上への動き等でも同じ)
  function forgetIfMoved(e: MouseEvent) {
    if (pressedAt && Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) >= SLOP_PX)
      pressedAt = null;
  }

  // 絵の外(周りの余白)を押したら閉じる。絵の上を押しても閉じない(見ている途中で、うっかり閉じないように)
  function onclick(e: MouseEvent & { currentTarget: HTMLElement }) {
    forgetIfMoved(e);
    if (!pressedAt) return;
    pressedAt = null;
    const images = e.currentTarget.querySelectorAll("img");
    if ([...images].some((img) => isOnPicture(img, e.clientX, e.clientY))) return;
    dialog.close();
  }

  function onkeydown(e: KeyboardEvent) {
    if (isImeKey(e)) return;
    if (e.key === "ArrowLeft") move(-1);
    else if (e.key === "ArrowRight") move(1);
  }
</script>

<!-- 画面全体で見るのは、払う所の上に重ねたボタンへ動かしたときも、動かしたと分かるように -->
<svelte:window onpointermove={forgetIfMoved} />

<!-- 画面いっぱいに出す(dialog の既定の大きさの上限と余白を外す)。
     背景は後ろのページが透けるよう黒を薄く重ね(暗すぎないように)、ぼかす(後ろの文字が、何枚目かの文字や画像と重なって読みにくくならないように)。
     黒の濃さはテーマで変える(light-dark。daisyUI がテーマごとに color-scheme を決めている)。
     暗いテーマはページがもともと暗く、明るいテーマと同じ濃さでは透けて見えないため薄くする。
     明るいテーマは、薄くすると白いページの上で、白い文字(何枚目か)が読めなくなるため、これより薄くしない。
     ボタンを Tab で選んだときの線は、何枚目かの文字と同じ白にする(既定の文字の色は、明るいテーマでは黒く、暗い背景に溶けるため)。
     下に払っている間は、動かした分だけ黒とぼかしを弱め(--shade)、後ろのページを見せていく(離すと閉じて、そこへ戻ると分かるように)。
     払っている間に画面ごと薄くしないのは、後ろの文字が絵に透けて、どちらも見にくいため。離して閉じるときは、ボタンごと消していく -->
{#snippet moveButton(step: number, label: string, side: string, icon: IconDrawing)}
  <IconButton
    {icon}
    {label}
    size="md"
    variant="viewer"
    class={["absolute top-1/2 -translate-y-1/2", side]}
    inactive={!canMove(step)}
    onclick={() => move(step)}
  />
{/snippet}

<!-- 後ろのぼかしは、Tailwind のぼかし専用のクラスを使わず、[] に直に書く(専用のクラスを使うと、使わない @property が多く出て CSS が大きくなるため) -->
<dialog
  class={[
    "m-0 h-dvh max-h-none w-dvw max-w-none bg-[light-dark(rgb(0_0_0/calc(70%*var(--shade))),rgb(0_0_0/calc(40%*var(--shade))))] p-0 text-white backdrop-filter-[blur(calc(var(--blur-sm)*var(--shade)))] [&_.btn]:outline-white",
    motion,
  ]}
  style:--shade={leaving ? 0 : 1 - swipe.offset.y / window.innerHeight}
  style:opacity={leaving ? 0 : 1}
  aria-label="画像の拡大表示"
  aria-describedby={positionId}
  bind:this={dialog}
  onclose={onDialogClose}
  {onkeydown}
>
  <div class="relative size-full">
    <!-- 払う所は、画面いっぱい(ボタンは、この上に重ねる)。画像は前後と横に並べて帯にし、払っている間は帯ごと指に付いて動かす
         (次・前の画像が、横から見えてくる)。離したら、移る先(移らなければ元の位置)へ動いて止まる。
         下に払って閉じるときは、そのまま下へ出ていく(出ていく間は、押す・払うを受けない。横に払うと、出ていく動きが途中で止まってしまうため)。
         ボタン・矢印キーで移るときも、同じように動く。動きを減らす設定の端末では、動かさずにすぐ替える・閉じる。
         動きの長さは、Material Design(第1版の Duration & easing)のスマホの目安の間(画面に入る動き 225ms と、ふつうの動き 300ms の間)。
         速さの変わり方は、同じ目安の standard curve(Tailwind の既定と同じ)。
         絵の外を押すと閉じる(キーボードでは Esc で閉じられるため、押すことだけを受ける) -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class={["size-full overflow-hidden", leaving && "pointer-events-none"]}
      onpointerdown={(e) => (pressedAt = { x: e.clientX, y: e.clientY })}
      {onclick}
      {@attach swipe.attach}
    >
      <div
        class={["relative size-full", motion]}
        style:transform="translate(calc({-index * 100}% + {swipe.offset.x}px), {leaving
          ? '100%'
          : `${swipe.offset.y}px`})"
        bind:this={strip}
        ontransitionend={onStripStop}
      >
        <!-- 1枚ごとに作る(読み込み・URL を、その画像の間だけ持つため)。今の画像のほかは、読み上げない -->
        {#each placed as { item, i } (i)}
          <!-- 周りの余白は、画面の端からボタンの内側の端まで(端との間の 8px と、ボタンの大きさ)。ボタンが絵に重ならないように -->
          <div
            class="absolute inset-0 p-12 not-pointer-fine:p-13"
            style:transform="translateX({i * 100}%)"
          >
            {#if "id" in item}
              <ViewerImage
                memoId={item.memoId}
                id={item.id}
                label="画像{i + 1}"
                current={i === index}
              />
            {:else}
              <ViewerBlobImage blob={item.blob} label="画像{i + 1}" current={i === index} />
            {/if}
          </div>
        {/each}
      </div>
    </div>
    <!-- 何枚目か。移ったら読み上げる(読み上げの囲みは開いている間ずっと置き、中身だけが変わる)。
         指で触る端末では、大きくしたボタンに合わせて下げ、右上のボタンと縦の真ん中を揃える。
         窓が文字の大きさに比べて狭ければ(app.css の bar)、左の端に寄せる(「10 / 10」の右の端が、ダウンロードのボタンに隠れないように)。
         見せる「n / m」は「スラッシュ」と読まれるため、読み上げには下の説明と同じ文を読ませる -->
    <p class="absolute top-4 left-4 text-sm not-pointer-fine:top-5 max-bar:left-2" role="status">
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
      <IconButton
        icon={XIcon}
        label="閉じる"
        size="md"
        variant="viewer"
        autofocus
        onclick={() => dialog.close()}
      />
    </div>
    <!-- 前へ・次へは、画面の縦の真ん中の左右の端に置く(払えることが分かりにくいPCでも、移れると分かるように)。
         端では押せないと見た目と読み上げで伝え、押しても何もしない(IconButton の inactive)。
         disabled にしないのは、押して端に着いたボタンが選べなくなり、選択がページに落ちて、矢印キーも効かなくなるため。
         押しは、押せない間もボタンで受ける(app.css の、押せないボタンの決まり)。素通りすると、後ろの、押すと閉じる所に届き、
         端のボタンを押しただけで閉じてしまうため -->
    {#if items.length > 1}
      {@render moveButton(-1, "前の画像", "left-2", ChevronLeftIcon)}
      {@render moveButton(1, "次の画像", "right-2", ChevronRightIcon)}
    {/if}
  </div>
</dialog>
