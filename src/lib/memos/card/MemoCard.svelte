<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import XIcon from "@lucide/svelte/icons/x";
  import TooLongAlert, { tooLongInput } from "../../ui/TooLongAlert.svelte";
  import { onDestroy, untrack } from "svelte";
  import IconButton from "../../ui/IconButton.svelte";
  import type { AttachedImage } from "#shared/db";
  import ImageErrors from "../../images/attach/ImageErrors.svelte";
  import ImagePicker from "../../images/attach/ImagePicker.svelte";
  import AttachStatus, { attachedMessage } from "../../images/attach/AttachStatus.svelte";
  import { onImagePaste } from "../../images/attach/paste";
  import { DROP_OUTLINE, DropZone } from "../../images/attach/drop.svelte";
  import LoadingMark from "../../images/viewer/LoadingMark.svelte";
  import { tellNotAttached } from "../../images/attach/NotAttached.svelte";
  import { closeCardAttachments, isCardSelected, openCardAttachments } from "./card-attachments";
  import { CardFocus } from "./card-focus.svelte";
  import CardBody, { CARD_BODY, CARD_FRAME } from "./CardBody.svelte";
  import CardThumbnails, { THUMBNAIL_SLOTS } from "./CardThumbnails.svelte";
  import { LinkBubble } from "./link/link-bubble.svelte";
  import OpenLinkBubble from "./link/OpenLinkBubble.svelte";
  import MemoTimes from "./MemoTimes.svelte";
  import { memoName } from "./memo-name";
  import { isEmptyMemo, MAX_BODY_LENGTH, type Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { findById } from "../../by-id";
  import { focusCardRow, rememberNeighbor } from "../card-list-focus";
  import { focusUndoRemove } from "../undo-offer/UndoRemoveImages.svelte";
  import { afterPress } from "../../focus/after-press";
  import { keepFocus } from "../../focus/keep-focus";
  import { EditHistory } from "../edit-history.svelte";
  import EditHistoryButtons, { announceStep } from "../EditHistoryButtons.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";
  import { route } from "../../nav/route.svelte";
  import { announce } from "../../ui/Announcer.svelte";

  let { memo }: { memo: Memo } = $props();
  // カードが消えた後にも使うため、取っておく(1つのカードは、いつも同じメモのもの)
  const memoId = untrack(() => memo.id);
  const name = $derived(memoName(memo));
  // 本文の入力欄と結び付ける説明の ID。長すぎるときの知らせと、「リンクを開く」の案内
  const id = $props.id();
  const tooLongId = `${id}-too-long`;

  // ゴミ箱に入れる。押したボタンはカードごと消えるため、その前に隣のカードを覚えておく(card-list-focus.ts)
  function trash() {
    if (textarea) rememberNeighbor(textarea);
    memos.moveToTrash(memo.id);
  }
  let article: HTMLElement;
  // 本文の入力欄(CardBody から bind:textarea で受け取る)
  let textarea = $state<HTMLTextAreaElement>();

  const bubble = new LinkBubble(`${id}-link-hint`);

  const isSelected = () => focus.selected;
  // 付け足す画像。縮め終えたら、すぐメモに付ける(カードはもうメモのため、「追加」のボタンはない)。
  // 上限の枚数は、もう添付した画像と合わせて数える
  const attachments = openCardAttachments(memoId, memos.imageCount, isSelected);
  // 選んだまま、戻る・進むで画面ごと消えたときも、空なら消す(離れたことが知らされないか、カードが消えた後に知らされ、
  // CardFocus からは片付けられないため)。ゴミ箱に入れた・ほかで消された・移された等でカードだけ消えたときは、画面は替わらないため消さない。
  // 消える最中は、状態を変えられず(state_unsafe_mutation)、読むと変わる前の値が返るため、画面が替わったかは済んでから確かめる
  const shownOn = route.current;
  onDestroy(() => {
    // 選んだまま消えたときに、欄から離れた知らせ(blur)を出さないブラウザがあるため、ここでも離れたことにする
    memos.blurBody(memo.id);
    closeCardAttachments(memoId, isSelected, tellNotAttached(memoId, name));
    queueMicrotask(() => {
      if (!route.is(shownOn) && focus.selected) removeIfEmpty();
    });
  });

  // 縮めている間にカードが消えても、メモがゴミ箱の外にあれば付ける(ほかの画面へ移った・ゴミ箱に入れてから戻した等)
  function attach(files: File[]): void {
    if (files.length === 0) return;
    // 添付し終えるまで、カードから離れても消えても、使っていることにする。空にして離れたメモとして、受け取った後の片付け(memos.takeUpUnsaved)や
    // ほかのタブが消すと、画像を付ける先がなくなるため
    const release = memos.useCard(memoId);
    const adding = attachments.add(files, addToMemo).finally(release);
    void adding.then(() => {
      // 続けて足した分も合わせて、最後に1度だけ伝える。カードが出ていれば、AttachStatus が伝える
      if (attachments.attaching || attachments.onScreen || attachments.added === 0) return;
      // 先の分が付いた後に、メモがゴミ箱に入れられた・消されていたら、付けたとは伝えない(付けられなかった画像のことは、もう伝えている)
      if (!findById(memos.list, memoId)) return;
      announce(attachedMessage(attachments.added), { background: true });
    });
  }

  // メモに付けて、付けられた枚数を返す
  async function addToMemo(images: AttachedImage[]): Promise<number> {
    if (!findById(memos.list, memoId)) {
      attachments.memoGone(findById(memos.trashed, memoId) !== undefined);
      return 0;
    }
    let unsaved = 0;
    const leftOut = await memos.addImages(memoId, images, (lost) => {
      unsaved = lost.length;
      attachments.unsaved(lost);
    });
    attachments.leftOut(leftOut);
    return images.length - leftOut - unsaved;
  }

  // カードの全体に、画像のファイルを落として付け足す(選んでいないカードにも)
  const dropZone = new DropZone(attach);

  // 空のメモ(本文が空白・改行だけで、画像もない。isEmptyMemo)にしてカードから離れたら(閉じたときも)、カードを消す(Keep と同じ。removeEmpty)。
  // ほかの端末・タブで空にしたメモは消さない(そこで書き直している途中かもしれないため。空のまま離れたら、そこで消す)。
  // 選んでいる間は消さない。全部消して書き直す途中・画像を差し替える途中でカードが消えると困るため。
  // 画像を添付している途中(縮めて、端末に書き終えるまで)も消さず、終えてから確かめる(消すと、縮め終えた画像を付けるメモがなく、黙って捨ててしまうため)
  // late: 離れたときではなく、待っていた画像を付けられずに空のままだと分かったとき
  function removeIfEmpty({ late = false } = {}) {
    if (attachments.attaching) {
      // 待つ間にカードに戻って選んでいれば、また離れたときに確かめる
      void attachments.settled().then(() => {
        if (!isCardSelected(memoId)) removeIfEmpty({ late: true });
      });
    } else if (isEmpty() && memos.isEmptiedHere(memoId)) removeEmpty(late);
  }

  // 画像を外して空になったメモは、その画像ごとゴミ箱に入れる(画像が中身だったため、戻せるように)。ほかは、戻す中身がないため、完全に消す
  function removeEmpty(late: boolean) {
    // 出た「元に戻す」から Esc で離れたときに選ぶ、隣のカード
    if (textarea) rememberNeighbor(textarea);
    const trashed = memos.trashEmptied(memoId);
    // 画像の知らせ(付けられなかった・上限の枚数)は、今カードに出したばかりで、カードごと消えるため、消えた後にも残る所に出す
    if (late) {
      const name = memoName(findById(memos.trashed, memoId) ?? { body: "", images: [] });
      attachments.moveErrors(tellNotAttached(memoId, name));
    }
    if (trashed) return;
    memos.deleteForever(memoId);
    // 見える人はカードが消えて分かるが、読み上げでは、離れた先を読むだけで、消えたことが分からないため、伝える(ゴミ箱に入れたことは、UndoTrash が伝える)
    announce("空のメモを削除しました。", { background: late });
  }

  function removeImage(id: string, byKeyboard: boolean) {
    memos.removeImage(memoId, id);
    if (byKeyboard) void focusUndoRemove();
  }

  // 変換中に届いて、まだ出していない本文があれば、それで確かめる(届いた本文ごと消さないように)。
  // カードが消えた後にも確かめるため、カードに渡されたものではなく、今のメモを見る。ゴミ箱に入れたメモ・もうないメモは、片付けない。
  // 画像は、端末に書いている途中で、まだ一覧に出していないものも数える
  function isEmpty(): boolean {
    const now = findById(memos.list, memoId);
    if (!now) return false;
    return isEmptyMemo(memos.arrivedBody(memoId) ?? now.body, memos.imageCount(memoId));
  }

  // カードを選んでいるか。選んでいる間だけ、画像を付ける・外す・ダウンロードする操作と、取り消し・やり直し・完了を出す
  // (一覧に何枚も並ぶため、いつも出すと、見るだけのときに邪魔で、間違えて押しやすい)
  const focus = new CardFocus(() => {
    history.clear();
    removeIfEmpty();
  });

  // 下の行(画像を付けるボタン等)を出すか
  const showsActions = $derived(focus.selected || attachments.attaching);
  // memo.id は見ない(打つたびに memo が替わり、持ち直すため)
  $effect(() => (focus.selected ? memos.useCard(memoId) : undefined));

  // 本文の取り消し・やり直し。カードを選んでから離れるまでの編集だけを戻す。
  // ほかの端末やタブから本文が変わったら、履歴を消す(前の本文に戻すと、その変更を黙って消すため)
  const history = new EditHistory(announceStep);
  $effect(() => history.sync(memo.body));
  // 変換中に届いた本文は、まだ欄に出さないが、届いた時点で履歴を消す(戻すと、打った本文として送られ、届いた本文を黙って消すため)
  $effect(() => {
    if (memos.arrivedBody(memo.id) !== undefined) history.clear();
  });

  // 押した所が、カードの空いた所か(本文・ボタン・リンク等、それ自体を押して使う物でない所)
  function isEmptyArea(target: EventTarget | null): boolean {
    return target instanceof Element && !target.closest("textarea, button, a, input, label");
  }

  // 本文を書いている間に空いた所を押しても、本文から離れない(離れると、スマホでキーボードが閉じ、カーソルが本文の終わりに移るため)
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

<!-- 枠の線は、書く欄と同じく、選んでいる間は濃く太く見せる(入力欄には枠線がないため。app.css の、選んでいる間の枠)。
     ファイルを持って上に来ている間は、点線で囲む(ここに落とせると分かるように)。
     空いた所を押したときの扱い(onpointerdown・onclick)は、押すことだけを受ける(キーボードでは本文に直接移れるため)。
     重ねる順をカードの中で閉じる。中の「未送信」の印・吹き出しが、画面の下の知らせより手前に出ないように -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
  data-memo-id={memo.id}
  class={[CARD_FRAME, dropZone.over && DROP_OUTLINE]}
  bind:this={article}
  {onpointerdown}
  {onclick}
  {@attach focus.attach}
  {@attach dropZone.attach}
>
  <!-- 送れるのを待っているメモ(オフライン・送れなかったとき)に付ける印。どれが届いていないかを示す。
       カードの右の縁の、×の横に重ねて出る -->
  {#if syncStatus.isWaiting(memo.id)}
    <WaitingMark />
  {/if}
  <div class={CARD_BODY}>
    <!-- 長すぎる本文は、サーバが受け付けないため保存しない(memos.updateBody)。カードを離れても、打った本文と知らせは出したままにし、
         短くすれば保存して送る。それまでに画面を閉じる等すると消えるため、保存されていないと伝える。本文が長いので、気付けるよう本文より上に出す -->
    <TooLongAlert
      message="メモが長すぎるため、保存されていません"
      text={memo.body}
      max={MAX_BODY_LENGTH}
      id={tooLongId}
    />
    <div class="flex items-start gap-2">
      <!-- 「リンクを開く」は入力欄のすぐ後に置き、Tab で入力欄から次に移れるようにする(削除より先) -->
      <CardBody
        body={memo.body}
        {name}
        card={() => article}
        bind:textarea
        {...bubble.describe(tooLongInput(memo.body, MAX_BODY_LENGTH, tooLongId))}
        oninput={(e) => memos.updateBody(memo.id, e.currentTarget.value)}
        onpaste={onImagePaste(attach)}
        onfocus={() => bubble.update()}
        oncompositionstart={() => memos.startConversion(memo.id)}
        oncompositionend={() => afterPress(() => memos.endConversion(memoId))}
        onblur={(e) => {
          // 変換中に届いた本文が出て、カードの高さが変わることがあるため、ほかの所を押して離れたなら、押し終えるまで待つ(変換も、押した瞬間に終わる。上の oncompositionend)
          afterPress(() => memos.blurBody(memoId));
          bubble.hideUnlessTo(e.relatedTarget);
        }}
        onkeydown={bubble.closeOnEscape}
        {@attach bubble.attachTextarea}
        {@attach history.attach}
      >
        <OpenLinkBubble {bubble} />
      </CardBody>
      <!-- 読み上げの名前に、どのメモかを入れる(カードごとにあるため。吹き出しは、見て分かるため「削除」だけ) -->
      <IconButton
        icon={XIcon}
        label="{name}を削除"
        title="削除"
        size="sm"
        data-press-series="trash-memo"
        onclick={trash}
      />
    </div>
    <!-- 縮め終えた画像(items)も、一緒に選んだ全部を縮め終えるまではメモに付かず、付けた画像も、端末に書き終えるまでは出ないため、待っている枚数に入れる -->
    <CardThumbnails
      memoId={memo.id}
      images={memo.images}
      {name}
      waiting={attachments.items.length + attachments.waiting + memos.hiddenImageCount(memo.id)}
      onremove={focus.selected ? removeImage : undefined}
    />
    <!-- 画像の知らせ(付けられなかった・上限の枚数)と、添付していることの読み上げは、選択が外れても出したままにする(結果が分かるように) -->
    <ImageErrors errors={attachments.errors} />
    <AttachStatus {attachments} />
    <!-- 画像を付けるボタン(と、その右に取り消し・やり直し・完了)は左下、作成・更新の日時は右下に、同じ行に並べる(行を増やさないように。狭いときは、日時を次の行の右に回す)。
         日時は、選んでいる間だけ出す(いつも出すと、1行のメモも2行分の高さになり、1画面に出せるカードが減るため)。
         ボタンの左と下の余白を、カードの内側の余白にそろえ(マウスを乗せたときの背景が、下だけ窮屈に見えないように)、日時はボタンと縦の真ん中でそろえる。
         日時の段落は、行の残りいっぱいに広げず(daisyUI の、カードの中の段落の決まりを消す)、段落ごと右に寄せる(縦に並べた作成と更新の、左の端をそろえるため)。
         狭い画面では、カードの内側の余白が狭く、日時だけが右の枠に寄って見えるため、右を空け、日時の右の端を、右上の「×」の線の端にそろえる
         (12px。「×」のボタンが大きい、指で触る端末では 18px)。その分、ボタンとの間は空けない
         (ボタンの絵の周りに空きがあり、空けると、幅 360px で日時が次の行に回りやすくなるため)。
         文字が大きくて、ボタンだけでも1行に収まらなければ、ボタンも折り返す(「完了」が画面の外に出ないように) -->
    {#if showsActions}
      <div
        class="flex flex-wrap items-center max-md:pr-3 md:gap-x-2 max-md:not-pointer-fine:pr-4.5"
      >
        <div class="flex flex-wrap">
          <ImagePicker {attachments} onpick={attach} />
          {#if focus.selected}
            <EditHistoryButtons {history} />
            <!-- 書き終えたことにする(スマホでは、カードの外の空いた所が狭く、離れる所が分かりにくいため)。
                 選択はカードの行に移す(本文ではないため、キーボードが閉じる。追加したカードと同じ)。行を選んだだけでは離れたことにならないため、離れたことにする(card-focus.svelte.ts)。離れたときの処理は、ほかの所へ離れたときと同じ。
                 押す間は本文を選んだままにする(押した瞬間にキーボードが閉じて、ボタンがずれないように) -->
            <IconButton
              icon={CheckIcon}
              label="完了"
              size="md"
              onpointerdown={keepFocus}
              onclick={() => {
                focusCardRow(memo.id);
                focus.leave();
              }}
            />
          {:else if memo.images.length >= THUMBNAIL_SLOTS}
            <!-- 選んでいないのにこの行を出しているのは、添付している途中だけ。画像の枠を空けられず、枠の回る印が出ないカードでは、ここに出す
                 (画像に重ねると、「+N」の文字が読めなくなるため)。場所は取らず、行の高さを変えない。すぐ付くときに、出しては消えないよう、長くかかっているときだけ出す(LoadingMark)。
                 添付していることは AttachStatus が読み上げるため、印の文は読み上げに出さない -->
            <div class="relative" aria-hidden="true">
              <LoadingMark loading disc={false} />
            </div>
          {/if}
        </div>
        {#if focus.selected}
          <MemoTimes class="ml-auto grow-0" createdAt={memo.createdAt} updatedAt={memo.updatedAt} />
        {/if}
      </div>
    {/if}
  </div>
</article>
