<script lang="ts">
  import TooLongAlert, { tooLongInput } from "../TooLongAlert.svelte";
  import { onDestroy } from "svelte";
  import { CROSS } from "../../ui/Icon.svelte";
  import IconButton from "../../ui/IconButton.svelte";
  import { Attachments } from "../../images/attach/attachments.svelte";
  import ImageErrors from "../../images/attach/ImageErrors.svelte";
  import ImagePicker from "../../images/attach/ImagePicker.svelte";
  import ResizeStatus from "../../images/attach/ResizeStatus.svelte";
  import { onImagePaste } from "../../images/attach/paste";
  import { DROP_OUTLINE, DropZone } from "../../images/attach/drop.svelte";
  import { keepFocus } from "../../focus/keep-focus";
  import { CardFocus } from "./card-focus.svelte";
  import CardBody from "./CardBody.svelte";
  import CardThumbnails from "./CardThumbnails.svelte";
  import { LinkBubble } from "./link/link-bubble.svelte";
  import MemoTimes from "./MemoTimes.svelte";
  import { memoName } from "./memo-name";
  import { isEmptyMemo, type Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { rememberNeighbor } from "../card-list-focus";
  import { EditHistory } from "../edit-history.svelte";
  import EditHistoryButtons from "../EditHistoryButtons.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";

  let { memo }: { memo: Memo } = $props();
  const name = $derived(memoName(memo.body));
  // 長すぎるときの知らせの ID(本文の入力欄と結び付ける)
  const tooLongId = $props.id();

  // ゴミ箱に入れる。押したボタンはカードごと消えるため、その前に隣のカードを覚えておく(card-list-focus.ts)
  function trash() {
    if (textarea) rememberNeighbor(textarea);
    memos.moveToTrash(memo.id);
  }
  let article: HTMLElement;
  // 本文の入力欄(CardBody から bind:textarea で受け取る)
  let textarea = $state<HTMLTextAreaElement>();

  const bubble = new LinkBubble();

  // 付け足す画像。縮め終えたら、すぐメモに付ける(カードはもうメモのため、「追加」のボタンはない)。
  // 上限の枚数は、もう添付した画像と合わせて数える
  const attachments = new Attachments(() => memo.images.length);
  onDestroy(() => {
    attachments.dispose();
    removeAfterResize = false;
  });

  async function attach(files: File[]) {
    await attachments.add(files);
    const images = attachments.take();
    if (images.length > 0) memos.addImages(memo.id, images);
    if (!removeAfterResize || attachments.resizing) return;
    removeAfterResize = false;
    // 縮められなかった等で、空のまま離れていたら、ここで消す。戻って選んでいれば、また離れたときに確かめる
    if (images.length === 0 && !focus.selected) removeIfEmpty();
  }

  // カードの全体に、画像のファイルを落として付け足す(選んでいないカードにも)
  const dropZone = new DropZone((files) => void attach(files));

  // 空のメモ(本文が空白・改行だけで、画像もない。isEmptyMemo)にしてカードから離れたら(閉じたときも)、カードを消す(Keep と同じ)。
  // 選んでいる間は消さない。全部消して書き直す途中・画像を差し替える途中でカードが消えると困るため。
  // 画像を縮めている途中も消さず、縮め終えてから確かめる(消すと、縮め終えた画像を付けるメモがなく、黙って捨ててしまうため)
  let removeAfterResize = false;
  function removeIfEmpty() {
    if (attachments.resizing) removeAfterResize = true;
    else if (isEmptyMemo(memo.body, memo.images.length)) memos.deleteForever(memo.id);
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
    if (!textarea || !isEmptyArea(e.target) || document.activeElement === textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }
</script>

<!-- カーソルの移動(クリック・矢印キー・入力)は、どれも選択の変化として知らされる -->
<svelte:document onselectionchange={() => bubble.update()} />

<!-- 枠の線は、書く欄と同じく、選んでいる間は濃く太く見せる(入力欄には枠線がないため。app.css の selected-frame)。
     ファイルを持って上に来ている間は、点線で囲む(ここに落とせると分かるように)。
     空いた所を押したときの扱い(onpointerdown・onclick)は、押すことだけを受ける(キーボードでは本文に直接移れるため)。
     重ねる順をカードの中で閉じる(isolate)。中の「未送信」の印・吹き出し(z-10)が、画面の下の知らせより手前に出ないように -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
  data-memo-id={memo.id}
  class={[
    "card isolate bg-base-100 border border-line selected-frame",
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
         短くすれば保存して送る。本文が長いので、気付けるよう本文より上に出す -->
    <TooLongAlert body={memo.body} id={tooLongId} />
    <div class="flex items-start gap-2">
      <!-- 「リンクを開く」は入力欄のすぐ後に置き、Tab で入力欄から次に移れるようにする(削除より先) -->
      <CardBody
        body={memo.body}
        card={() => article}
        bind:textarea
        {...tooLongInput(memo.body, tooLongId)}
        oninput={(e) => memos.update(memo.id, e.currentTarget.value)}
        onpaste={onImagePaste((files) => void attach(files))}
        onfocus={() => bubble.update()}
        onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
        onkeydown={bubble.closeOnEscape}
        {@attach bubble.attachTextarea}
        {@attach history.attach}
      >
        <!-- 押しても入力欄を選んだままにする(入力欄から離れると、吹き出しが消えるため)。
             URL は吹き出しのすぐそばの本文に見えているため、吹き出しには出さない(読み上げ用の名前にだけ入れる)。
             新しいタブで開くことも、読み上げ用の名前で伝える(見た目は「↗」で伝わるため)。
             背景はカードより一段濃くし、本文と見分けやすくする -->
        {#if bubble.current}
          {@const current = bubble.current}
          <a
            class="link absolute z-10 w-max rounded-box border border-line bg-base-200 px-3 py-1 text-sm shadow-sm"
            href={current.url}
            aria-label="リンクを開く（新しいタブ）: {current.url}"
            target="_blank"
            rel="noopener noreferrer"
            onpointerdown={keepFocus}
            onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
            onkeydown={bubble.closeOnEscape}
            {@attach bubble.attachBubble}
            {@attach (element) => bubble.place(element, current)}
          >
            リンクを開く ↗
          </a>
        {/if}
      </CardBody>
      <!-- 読み上げの名前に、どのメモかを入れる(カードごとにあるため。吹き出しは、見て分かるため「削除」だけ) -->
      <IconButton label="{name}を削除" title="削除" size="sm" onclick={trash}>
        <path d={CROSS} />
      </IconButton>
    </div>
    <CardThumbnails
      memoId={memo.id}
      images={memo.images}
      {name}
      onremove={focus.selected ? (id) => memos.removeImage(memo.id, id) : undefined}
    />
    <!-- 縮めている途中・知らせがあるときは、選択が外れても出したままにする(結果が分かるように) -->
    <ImageErrors errors={attachments.errors} />
    <ResizeStatus {attachments} />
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
