<script lang="ts">
  import { onDestroy } from "svelte";
  import Icon, { CROSS } from "../../Icon.svelte";
  import { autosize } from "../../autosize";
  import { Attachments } from "../../images/attach/attachments.svelte";
  import ImageErrors from "../../images/attach/ImageErrors.svelte";
  import ImagePicker from "../../images/attach/ImagePicker.svelte";
  import { onImagePaste } from "../../images/attach/paste";
  import { DROP_OUTLINE, DropZone } from "../../images/attach/drop.svelte";
  import { keepFocus } from "../../keep-focus";
  import { CardFocus } from "./card-focus.svelte";
  import CardThumbnails from "./CardThumbnails.svelte";
  import CollapseToggle from "./CollapseToggle.svelte";
  import { Collapsible } from "./collapsible.svelte";
  import { LinkBubble } from "./link-bubble.svelte";
  import MemoTimes from "./MemoTimes.svelte";
  import { isEmptyMemo, isTooLong, lengthLabel, type Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { EditHistory } from "../edit-history.svelte";
  import EditHistoryButtons from "../EditHistoryButtons.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";

  let { memo }: { memo: Memo } = $props();
  let article: HTMLElement;
  let textarea: HTMLTextAreaElement;

  // 長い本文は、決まった行数で止めて折りたたむ
  const collapsible = new Collapsible();
  const bubble = new LinkBubble();

  // 本文が変わったとき(入力・ほかの端末やタブからの変更)に確かめ直す。
  // ほかからの変更では入力のイベントが起きず、高さも合わせ直されないため、ここで合わせる
  $effect(() => {
    void memo.body;
    collapsible.measure();
  });

  // 付け足す画像。縮め終えたら、すぐメモに付ける(カードはもうメモのため、「追加」のボタンはない)。
  // 上限の枚数は、もう添付した画像と合わせて数える
  const attachments = new Attachments(() => memo.images.length);
  onDestroy(() => attachments.dispose());

  async function attach(files: File[]) {
    await attachments.add(files);
    const images = attachments.take();
    if (images.length > 0) memos.addImages(memo.id, images);
  }

  // カードの全体に、画像のファイルを落として付け足す(選んでいないカードにも)
  const dropZone = new DropZone((files) => void attach(files));

  // 空のメモ(本文が空白・改行だけで、画像もない。isEmptyMemo)にしてカードから離れたら(閉じたときも)、カードを消す(Keep と同じ)。
  // 選んでいる間は消さない。全部消して書き直す途中・画像を差し替える途中でカードが消えると困るため
  function removeIfEmpty() {
    if (isEmptyMemo(memo.body, memo.images.length)) memos.deleteForever(memo.id);
  }

  // カードを選んでいるか。選んでいる間だけ、画像を付ける・外す操作と、取り消し・やり直しを出す
  // (一覧に何枚も並ぶため、いつも出すと、見るだけのときに邪魔で、間違えて押しやすい)
  const focus = new CardFocus(() => {
    history.clear();
    removeIfEmpty();
  });

  // 本文の取り消し・やり直し。カードを選んでから離れるまでの編集だけを戻す。
  // ほかの端末やタブから本文が変わったら、履歴を消す(前の本文に戻すと、その変更を黙って消すため)
  const history = new EditHistory();
  $effect(() => history.sync(memo.body));

  // 押した所が、カードの空いた所か(本文・ボタン・リンク等、それ自体を押して使う物でない所)
  function isEmptyArea(target: EventTarget | null): boolean {
    return target instanceof Element && !target.closest("textarea, button, a, input, label");
  }

  // 本文を書いている間に空いた所を押しても、本文から離れない(離れると、空のカードが消え、画像の操作が隠れるため)
  function onpointerdown(e: PointerEvent) {
    if (isEmptyArea(e.target) && document.activeElement === textarea) e.preventDefault();
  }

  // 空いた所を押したら、本文を書けるようにする(本文の終わりにカーソルを置く。書いている間なら、カーソルは動かさない)。
  // 触れた瞬間ではなく、押し終えたときにする(スマホで、カードに触れて一覧をスクロールしただけで、キーボードが出ないように)
  function onclick(e: MouseEvent) {
    if (!isEmptyArea(e.target) || document.activeElement === textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }
</script>

<!-- カーソルの移動(クリック・矢印キー・入力)は、どれも選択の変化として知らされる -->
<svelte:document onselectionchange={() => bubble.update()} />

<!-- 枠の線は、書く欄と同じく、選んでいる間は濃くする(入力欄には枠線がないため)。
     ファイルを持って上に来ている間は、点線で囲む(ここに落とせると分かるように)。
     空いた所を押したときの扱い(onpointerdown・onclick)は、押すことだけを受ける(キーボードでは本文に直接移れるため) -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
  class={[
    "card bg-base-100 border border-line focus-within:border-line-strong",
    dropZone.over && DROP_OUTLINE,
  ]}
  bind:this={article}
  {onpointerdown}
  {onclick}
  {@attach focus.attach}
  {@attach dropZone.attach}
>
  <!-- 送れるのを待っているメモ(オフライン・送れなかったとき)に付ける印。どれが届いていないかを示す。
       カードの右の縁の、×の横に重ねて出る(×・マウスを乗せたときの背景とも重ならない) -->
  {#if syncStatus.isWaiting(memo.id)}
    <WaitingMark />
  {/if}
  <!-- 余白は daisyUI の既定(1.5rem)より詰める(カードが縦に大きくなりすぎ、スマホでは本文の幅も狭くなるため) -->
  <div class="card-body gap-2 p-4">
    <!-- 長すぎる本文は、サーバが受け付けないため保存しない(memos.update)。カードを離れても、打った本文と知らせは出したままにし、
         短くすれば保存して送る。知らせは書く欄と同じ文にする。本文が長いので、気付けるよう本文より上に出す -->
    {#if isTooLong(memo.body)}
      <p class="text-sm text-error" role="alert">
        メモが長すぎます（{lengthLabel(memo.body)}）。
      </p>
    {/if}
    <div class="flex items-start gap-2">
      <!-- 「リンクを開く」は入力欄のすぐ後に置き、Tab で入力欄から次に移れるようにする(削除より先)。
           吹き出しの位置の基準にするため relative にする -->
      <div class="relative flex min-w-0 flex-1 flex-col gap-1">
        <!-- daisyUI の入力欄の最低の高さ(5rem)は外し、1行のメモは1行分の高さにする。
             折りたたんでいる間は、下の端を薄くして続きがあることを示す -->
        <textarea
          bind:this={textarea}
          class={[
            "textarea textarea-ghost min-h-0 w-full",
            collapsible.collapsed && "mask-b-from-70%",
          ]}
          style:max-height={collapsible.collapsed ? `${collapsible.height}px` : null}
          rows="1"
          aria-label="メモ"
          value={memo.body}
          oninput={(e) => memos.update(memo.id, { body: e.currentTarget.value })}
          onpaste={onImagePaste((files) => void attach(files))}
          onfocus={() => {
            collapsible.expand();
            bubble.update();
          }}
          onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
          {@attach autosize}
          {@attach collapsible.attach}
          {@attach bubble.attachTextarea}
          {@attach history.attach}></textarea>
        <!-- 押しても入力欄を選んだままにする(入力欄から離れると、吹き出しが消えるため)。
             URL は吹き出しのすぐそばの本文に見えているため、吹き出しには出さない(読み上げ用の名前にだけ入れる)。
             背景はカードより一段濃くし、本文と見分けやすくする -->
        {#if bubble.current}
          {@const current = bubble.current}
          <a
            class="link absolute z-10 w-max rounded-box border border-line bg-base-200 px-3 py-1 text-sm shadow-sm"
            href={current.url}
            aria-label="リンクを開く: {current.url}"
            target="_blank"
            rel="noopener noreferrer"
            onpointerdown={keepFocus}
            onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
            {@attach bubble.attachBubble}
            {@attach (element) => bubble.place(element, current)}
          >
            リンクを開く ↗
          </a>
        {/if}
        <CollapseToggle {collapsible} card={() => article} class="self-start" />
      </div>
      <button
        class="btn btn-ghost btn-square btn-sm"
        type="button"
        aria-label="削除"
        title="削除"
        onclick={() => memos.moveToTrash(memo.id)}
      >
        <Icon size="sm"><path d={CROSS} /></Icon>
      </button>
    </div>
    <CardThumbnails
      images={memo.images}
      onremove={focus.selected ? (id) => memos.removeImage(memo.id, id) : undefined}
    />
    <!-- 縮めている途中・知らせがあるときは、選択が外れても出したままにする(結果が分かるように) -->
    <ImageErrors errors={attachments.errors} />
    <!-- 画像を付けるボタン(と、その右に取り消し・やり直し)は左下、作成・更新の日時は右下に、同じ行に並べる(行を増やさないように。狭いときは、日時を次の行の右に回す)。
         日時は、選んでいる間だけ出す(いつも出すと、1行のメモも2行分の高さになり、1画面に出せるカードが減るため)。
         どちらも行の下の端にそろえ、日時の右と下の余白を、カードの内側の余白にそろえる。
         ボタンは、アイコンの絵の下に空きがある(32px の中の 20px)ため、その分(6px)だけ下にずらし、絵の下の端を日時の下の端にそろえる
         (左はずらさない。本文の書き出しより大きく左に出て、窮屈に見えるため) -->
    {#if focus.selected || attachments.resizing}
      <div class="flex flex-wrap items-end gap-x-2">
        <div class="-mb-1.5 flex">
          <ImagePicker {attachments} onpick={(files) => void attach(files)} />
          {#if focus.selected}
            <EditHistoryButtons {history} />
          {/if}
        </div>
        {#if focus.selected}
          <MemoTimes
            class="ml-auto text-right"
            createdAt={memo.createdAt}
            updatedAt={memo.updatedAt}
          />
        {/if}
      </div>
    {/if}
  </div>
</article>
