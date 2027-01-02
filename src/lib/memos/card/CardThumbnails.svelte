<script module lang="ts">
  // カードに並べる枠の数。画像がこれより多ければ、最後の枠に残りの枚数(+N)を出す。
  // カードが広ければ、全部が1列に並ぶ(下の一覧の列の数)
  export const THUMBNAIL_SLOTS = 4;
</script>

<script lang="ts">
  import type { MemoImage } from "#shared/image";
  import ImageRemoveButton from "../../images/attach/ImageRemoveButton.svelte";
  import { viewer } from "../../images/viewer/viewer.svelte";
  import { imageFileName, loadImageToSave, saveImage } from "../../images/viewer/save-image";
  import { keepFocus } from "../../focus/keep-focus";
  import { bodyOrPicker, cardBodyOf } from "../card-list-focus";
  import ErrorLine from "../../ui/ErrorLine.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import { rereadWhenReadable } from "../../ui/reread.svelte";
  import CardThumbnail from "./CardThumbnail.svelte";
  import ThumbnailDownloadButton from "./ThumbnailDownloadButton.svelte";

  // カードに添付した画像を、正方形の枠で横に並べる(縦長の画像でも、カードが高くならないように)。
  // 枠に収まらない分は、最後の枠に「+N」で数を出す(その枠の画像を、後ろに薄く出す)。押すと、その画像(「+N」は、その枠の画像)から大きく見る。
  // onremove を渡すと(カードを選んでいる間)、全部の画像を並べ(どれでも外せるように)、1枚ずつ「×」で外せ、ダウンロードできる。
  // waiting: 付け足している途中の(まだ images にない)枚数。画像の後ろに、その分の枠を空けておき、最初の枠に回る印を出す(まとめて付くため、どれの途中かは分けない)。
  // memoId: 画像が付いているメモ(読むときに渡す)。
  // name: どのメモか(memoName。大きく見るボタンの読み上げの名前に入れる。カードごとにあるため)
  let {
    memoId,
    images,
    name,
    waiting = 0,
    onremove,
  }: {
    memoId: string;
    images: readonly MemoImage[];
    name: string;
    waiting?: number;
    onremove?: (id: string, byKeyboard: boolean) => void;
  } = $props();

  const overflow = $derived(!onremove && images.length > THUMBNAIL_SLOTS);
  const shown = $derived(overflow ? images.slice(0, THUMBNAIL_SLOTS - 1) : images);
  const rest = $derived(images.length - shown.length);
  // 「+N」の枠に薄く出す画像(全部並べていれば undefined)
  const behind = $derived(images[shown.length]);
  // 選んでいないカードでは、付いた後と同じ高さになるよう、画像と合わせて THUMBNAIL_SLOTS までにする(「+N」が出ていれば、負になり、1つも出ない)。
  // もう4枚以上あるカードでは、枠と一緒に回る印も出ない(付け終えるまでの間だけのため、ほかの所には出さない)
  const waitingSlots = $derived(
    onremove ? waiting : Math.min(waiting, THUMBNAIL_SLOTS - images.length),
  );

  // 枠の見た目(正方形・角を丸める・読み終えるまでの地の色)。サムネイル・「+N」・付け足している途中の枠で揃える
  const frame = "aspect-square overflow-hidden rounded-box bg-base-200";

  // 並べ方が変わる(「+N」にまとめる・全部並べる)前に、開くボタンを選んでいたら、並べ直した後も、同じ画像から開くボタンを選ぶ。
  // 選んでいないカードの「+N」に Shift+Tab で入ると、カードを選んで全部並べ直し、「+N」が消えて、選択がページの頭に落ちるため
  let list = $state<HTMLUListElement>();
  let refocus: string | undefined;
  $effect.pre(() => {
    void overflow;
    const active = document.activeElement;
    if (active instanceof HTMLElement && list?.contains(active)) refocus = active.dataset.start;
  });
  $effect(() => {
    void overflow;
    if (refocus === undefined) return;
    list?.querySelector<HTMLElement>(`[data-start="${refocus}"]`)?.focus();
    refocus = undefined;
  });

  // ダウンロードできなかった画像。知らせを出す。次にダウンロードを押したとき・カードから離れたときに消す。
  // 画像が外されたら、知らせも消す(何枚目かは、今の並びで数える)
  let failedId = $state<string>();
  const failedAt = $derived(images.findIndex((image) => image.id === failedId));
  // サーバにもまだない・サーバの失敗・通信の失敗のどれでも合う文にする(どれかは、読む所から伝わらないため)
  const failure = $derived(
    failedAt >= 0
      ? `画像${failedAt + 1}をダウンロードできませんでした。しばらくしてから、再度試してください。`
      : undefined,
  );
  let region = $state<HTMLElement>();
  const reread = rereadWhenReadable(
    () => failure,
    () => region,
  );
  $effect.pre(() => {
    if (!onremove) failedId = undefined;
  });

  // 押してから画像を読み、保存する。
  // 大きく見る画面と違い、前もって読まない(カードを選ぶたびに、全部の画像の大きい画像を落とさないように)。
  // 読む間に、スマホの共有の画面を開けなくなったときは、ダウンロードに切り替わる(saveImage)。
  // 読めなかったら、そう伝える。読んでいる間にカードから離れていたら、知らせは出さない(戻ったときに、前の知らせが出ないように)
  async function download(id: string) {
    failedId = undefined;
    const blob = await loadImageToSave(memoId, id);
    if (blob) await saveImage(blob, imageFileName(blob.type));
    else if (onremove) failedId = id;
  }

  // 選んでいる画像のボタン(開く・「×」・ダウンロード)が、ほかの端末・タブで画像が外されて消えるなら、
  // カードの「画像を添付」(ゴミ箱のカードでは行)を選ぶ(選択がページの頭に落ちると、カードから離れたことにもなるため)。
  // 本文は選ばない(ボタンに押そうとした Enter・Space が、本文に入るため)。消す前(画面を書き換える前)に選ぶ
  $effect.pre(() => {
    const ids = new Set(images.map((image) => image.id));
    const row = [...(list?.querySelectorAll<HTMLElement>("[data-image]") ?? [])].find((item) =>
      item.contains(document.activeElement),
    );
    if (list && row && !ids.has(row.dataset.image ?? ""))
      bodyOrPicker(cardBodyOf(list), false)?.focus();
  });
</script>

<!-- 押すと、start 枚目(0から数える)の画像から大きく見る。
     押してもカードを選ばない(押した瞬間に選ぶと「×」・ダウンロードと「画像を添付」が出てカードの形が変わり、
     閉じた後も選択がこのボタンに戻って、選んだままになるため)。
     画像の縁に、カードの枠と同じ線を重ねる(カードと同じ色の画像、例えば白い画像でも、どこにあるか分かるように)。
     押せる所の線(line-strong)にしないのは、どの写真にも濃い枠が付き、ほとんど白い画像のほかでは邪魔なため -->
{#snippet openButton(start: number, label: string, className: string, text = "")}
  <button
    class={[className, "cursor-zoom-in border border-line"]}
    type="button"
    aria-label={label}
    data-start={start}
    onpointerdown={keepFocus}
    onclick={() =>
      viewer.open(
        images.map(({ id }) => ({ memoId, id })),
        start,
      )
    }
  >
    {text}
  </button>
{/snippet}

{#if images.length + waiting > 0}
  <!-- 1列に4つ並べる。文字の大きさに比べてカードが狭いときは、3つ、2つと減らす。重ねるボタンは文字と一緒に大きくなるが、
       枠はカードの幅で決まるため、4つのままでは、ダウンロードのボタンが画像の真ん中(押すと大きく見る所)と「×」を覆う。
       境目の 19.5rem は、4つ並べても、画像の真ん中がダウンロードの押せる所から、文字の大きさの4分の1ほど離れる幅。
       17rem は、文字が 16px のときの、幅 320px のスマホのカードの中(278px)が、2つにならず3つになる値。
       文字が 32px で、画面の幅が 360px に足りないスマホ(320px 等)では、2つでも真ん中を覆うが、
       画像のほかの所を押せば開くため、1つずつにはしない -->
  <div class="@container">
    <!-- 枠だけの間は、中が空の並びになるため、読み上げに出さない。
         role="list" は、Safari の VoiceOver に並びと伝えるため(行頭の印を消した並びは、付けないと、並びとして読まない) -->
    <ul
      bind:this={list}
      class="grid grid-cols-4 gap-2 @max-[19.5rem]:grid-cols-3 @max-[17rem]:grid-cols-2"
      role="list"
      aria-label="添付した画像"
      aria-hidden={images.length === 0 || undefined}
    >
      {#each shown as image, i (image.id)}
        <li class="relative" data-image={image.id}>
          <div class={frame}><CardThumbnail {memoId} id={image.id} label="画像{i + 1}" /></div>
          <!-- 画像に重ねて押せる所を置く(画像を包むと、読み上げで画像が見えなくなるため) -->
          {@render openButton(i, `${name}の画像${i + 1}を拡大表示`, "absolute inset-0 rounded-box")}
          {#if onremove}
            <ImageRemoveButton
              position={i + 1}
              onremove={(byKeyboard) => onremove(image.id, byKeyboard)}
            />
            <ThumbnailDownloadButton position={i + 1} ondownload={() => download(image.id)} />
          {/if}
        </li>
      {/each}
      {#if behind}
        <!-- 後ろに、その枠の画像を薄く出す(続きの画像があると分かるように。名前は「+N」のボタンが持つため、画像には付けない)。
             濃さは35%。暗いテーマで白っぽい画像のときも、「+N」の文字が読めるように(40%では、比が4.1しかなかった。35%なら4.9) -->
        <!-- はみ出しを切り取る枠は内側に置き、ボタンは外に重ねる(ボタンを Tab で選んだときの線が、枠で切れないように)。
             ボタンの名前は、見えている「+N」で始める(声で操作する人が、見えている文字で押せるように)。
             残りの枚数は、行(li)ではなくボタンの名前で伝える(行の名前は、読み上げによっては読まれないため) -->
        <li class="relative">
          <div class={frame}>
            <div class="size-full opacity-35">
              <CardThumbnail {memoId} id={behind.id} label="" />
            </div>
          </div>
          {@render openButton(
            shown.length,
            `+${rest}枚 ${name}の画像${shown.length + 1}から拡大表示`,
            "absolute inset-0 grid place-items-center rounded-box text-lg font-semibold",
            `+${rest}`,
          )}
        </li>
      {/if}
      {#each { length: waitingSlots }, i}
        <li class={[frame, "grid place-items-center border border-line"]} aria-hidden="true">
          {#if i === 0}<span class="loading loading-spinner loading-sm"></span>{/if}
        </li>
      {/each}
    </ul>
  </div>
  <!-- 知らせの囲みは、選んでいる間ずっと置く(知らせだけを出し入れする。LiveRegion) -->
  {#if onremove}
    <LiveRegion shown={failure !== undefined} urgent bind:element={region}>
      <!-- モーダルの dialog の後ろ・止めた所で変わった文は、読めるようになったときに入れ直して読ませる(reread.svelte.ts) -->
      {#key reread.count}<ErrorLine>{failure}</ErrorLine>{/key}
    </LiveRegion>
  {/if}
{/if}
