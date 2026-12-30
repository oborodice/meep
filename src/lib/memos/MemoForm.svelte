<script module lang="ts">
  // 今出ている書く欄に、画像を付ける。ファイルを選ぶ画面を開いている間に、見ていたカテゴリがほかで消されると、書く欄は全てのメモのものに替わる。
  // 選んだファイルは前の書く欄に届くため、今の書く欄に渡す(前の書きかけは、空なら片付けられていて、付けても失われるため)。
  // 書く欄のない画面(ゴミ箱)に移っていたら、ファイルを選び始めた画面の書きかけに付ける(その画面に戻ると出る)
  let attachToShown: (files: File[]) => void;
</script>

<script lang="ts">
  import { keepFocus } from "../focus/keep-focus";
  import { hasFinePointer } from "../focus/pointer";
  import TooLongAlert, { tooLongInput } from "../ui/TooLongAlert.svelte";
  import { flushSync, onDestroy, onMount, tick, untrack } from "svelte";
  import { categories } from "../categories/categories.svelte";
  import { drafts } from "./drafts.svelte";
  import { autosize, fitHeight } from "../autosize";
  import { isTooLong, MAX_BODY_LENGTH } from "#shared/memo";
  import ImageErrors from "../images/attach/ImageErrors.svelte";
  import ImagePicker from "../images/attach/ImagePicker.svelte";
  import ResizeStatus from "../images/attach/ResizeStatus.svelte";
  import { tellNotAttached } from "../images/attach/NotAttached.svelte";
  import { onImagePaste } from "../images/attach/paste";
  import { DROP_OUTLINE, DropZone } from "../images/attach/drop.svelte";
  import ImageRemoveButton from "../images/attach/ImageRemoveButton.svelte";
  import { viewer } from "../images/viewer/viewer.svelte";
  import { memos } from "./memos.svelte";
  import { bodyOrPicker, focusCardRow } from "./card-list-focus";
  import { EditHistory } from "./edit-history.svelte";
  import EditHistoryButtons, { announceStep } from "./EditHistoryButtons.svelte";
  import LinkUnderlines from "./card/link/LinkUnderlines.svelte";
  import { announce } from "../ui/Announcer.svelte";
  import { takeFormFocus, type FormFocus } from "../categories/deleted-elsewhere";
  import { isImeKey } from "../ime";

  // categoryId: 書いたメモを入れるカテゴリ。省くと未分類(全てのメモの画面)。
  // focusOnOpen: できたときに入力欄を選ぶか(いつ選ぶかは、App.svelte が決める)
  let {
    categoryId = null,
    focusOnOpen = true,
  }: { categoryId?: string | null; focusOnOpen?: boolean } = $props();

  // この画面の書きかけの続きから始める(drafts.svelte.ts)。取り消しの履歴は持ち越さない(出した本文から始める)。
  // できたときに1度だけ決める(後で categoryId が変わっても、替えない)
  const openedIn = untrack(() => categoryId);
  let draft = $state.raw(untrack(() => drafts.open(openedIn)));
  const attachments = $derived(draft.attachments);
  // 見ていたカテゴリがほかで消されて、全てのメモに移ってきたときに、前の書く欄で選んでいた所
  const carriedFocus = untrack(() => (categoryId === null ? takeFormFocus() : undefined));

  // 空なら、閉じた・読み込み直したタブが残した書きかけを引き取る。端末から読む間に打ち始めていたら、打った方を残す
  // (引き取った方は、打った方を追加するか空にした後、次にこの画面を開いたときに出る)
  // 引き取る間にカテゴリが変わっても、先に始めた分を捨てない(引き取り終えた書きかけが、出ないまま残るため)
  let closed = false;
  // 書きかけを片付けた後に分かるのは、追加したメモの画像を、端末に保存できなかったこと(drafts.svelte.ts の close)
  const tellAfterAdding = tellNotAttached("added", "追加したメモ");
  async function claim(options?: { moved: boolean }) {
    if (!draft.blank) return;
    const claimed = await drafts.claim(categoryId, options);
    // 付けられなかった画像の知らせだけがある書きかけは、空でも、開いたときに受け取っている(drafts.svelte.ts の pick)
    if (!claimed || claimed === draft || closed || !draft.blank) return;
    drafts.close(draft, tellAfterAdding);
    draft = claimed;
    // 本文が入力欄に反映されてから、高さを合わせる
    await tick();
    if (!closed) fitHeight(input);
  }
  // メモより先に出すため、できてすぐ始める(start.ts が、引き取り終えるのを待ってから、メモを読む)
  void untrack(() => claim());
  // 消えたカテゴリのものと分かるようになったら、もう一度試す(全てのメモの書く欄に移ってくるため)。
  // カテゴリを足した・名前を変えただけのときは試さない(関わりのない書きかけが、書こうとしている欄に急に出ないように)
  let revision: string | undefined;
  $effect(() => {
    const before = revision;
    revision = categories.missingRevision;
    if (before !== undefined && before !== revision) void untrack(() => claim({ moved: true }));
  });

  let input: HTMLTextAreaElement;
  // 本文の取り消し・やり直し。追加して本文を空にしたら、履歴を消す(次のメモの編集に持ち越さない)
  const history = new EditHistory(announceStep);
  $effect(() => history.sync(draft.body));
  const tooLong = $derived(isTooLong(draft.body));
  // 長すぎるときの知らせの ID(入力欄と結び付ける)
  const tooLongId = $props.id();
  // 本文が空でも、画像があれば追加できる(画像だけのメモ)。縮めている間は追加できない
  const canAdd = $derived(!draft.empty && !tooLong && !attachments.resizing);
  // 「追加」を選んだまま押せなくなったら(画像を落として縮め始めた等)、入力欄(スマホでは「画像を添付」。card-list-focus.ts)を選ぶ。
  // disabled になると、選択がページの頭に落ちるため。押せなくする前に選ぶ
  let submit: HTMLButtonElement;
  $effect.pre(() => {
    if (!canAdd && submit && document.activeElement === submit) bodyOrPicker(input)?.focus();
  });

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  // 前の書く欄を選んでいたなら、端末によらず書く欄を選ぶ(書いていた所に戻す。deleted-elsewhere.ts)
  onMount(() => {
    if (carriedFocus === "button") bodyOrPicker(input, false)?.focus();
    else if (carriedFocus) {
      // 選ぶ前に、前と同じ所にカーソルを置く(先に選ぶと、ブラウザが本文の終わりまでスクロールするため)
      const { selectionStart, selectionEnd, selectionDirection } = carriedFocus;
      input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      input.focus();
    } else if (focusOnOpen && hasFinePointer()) input.focus();
  });

  // 書いている途中なら、移った先でもこの書きかけを出すようにし、選んでいる所を返す(見ていたカテゴリが消されて移るときに渡す。CategoryPage.svelte)。
  // 書きかけが空か、書く欄の中を選んでいなければ undefined(ほかの書きかけより先に出すこともしない)
  let form: HTMLFormElement;
  export function handOverFocus(): FormFocus | undefined {
    const active = document.activeElement;
    if (draft.blank || !form.contains(active)) return undefined;
    // 移った先に、もっと後に書いたほかの書きかけがあっても、こちらを出す(続けて打ったものが、ほかの書きかけに入らないように)
    draft.updatedAt = Date.now();
    if (active !== input) return "button";
    const { selectionStart, selectionEnd, selectionDirection } = input;
    return { selectionStart, selectionEnd, selectionDirection };
  }

  onDestroy(() => {
    closed = true;
    // 見ていたカテゴリを自分で消したときは、先に全てのメモの書く欄ができ、この書きかけを受け取っていることがある
    // (付けられなかった画像の知らせだけがあるもの。drafts.svelte.ts の pick)。使っている途中のものを片付けない
    if (draft.categoryId === openedIn) drafts.close(draft, tellAfterAdding);
    if (attachToShown === attachHere)
      attachToShown = (files) => void drafts.open(openedIn).attachments.add(files);
  });
  const attachHere = (files: File[]) => void attachments.add(files);
  attachToShown = attachHere;
  const attach = (files: File[]) => attachToShown(files);
  function removeImage(i: number) {
    attachments.remove(i);
    announce("画像を削除しました。");
  }
  // 書く欄の全体に、画像のファイルを落として付ける
  const dropZone = new DropZone(attach);

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!canAdd) return;
    const memo = memos.add(draft.body, categoryId, attachments.images, {
      onUnsaved: attachments.unsaved,
      id: draft.id,
    });
    // ボタンで追加すると選択がボタンに移る。マウスが主の端末(PC)では、続けて書けるよう入力欄に戻す。
    // スマホでは、追加したカードをすぐ画面に出し、その行を選ぶ(入力欄に戻すとキーボードが出たままで、追加したカードを隠すため。
    // 続けて書くことは少ない)。欄を空にする前に選ぶ(空にして「追加」を押せなくなると、書く欄の中を選び直すため)
    if (hasFinePointer()) {
      input.focus();
    } else {
      flushSync();
      focusCardRow(memo.id);
    }
    drafts.added(draft);
    // 本文を消して画像だけを追加したときは、本文が変わらず sync では消えないため、ここでも消す
    history.clear();
    // 見える人は新しいカードで分かるが、読み上げでは追加できたか分からないため
    // (PC では欄が空になり選択も残る。スマホでも、カードの行を選んだだけでは、追加したと分からない)
    announce("追加しました。");
    // 空にした値が入力欄に反映されてから、高さを戻す
    await tick();
    fitHeight(input);
  }

  // PC で、追加した後に「追加」をもう一度押しても、続けて書けるように、入力欄を選んだままにする。
  // すぐ続けた2度目は stray-press.ts が止めるため、これは、それより遅い2度目のため。
  // 効くのは、追加しても「追加」が動かないとき(長い本文・画像があったときは、欄が縮み、2度目はこの列の外に当たる)。
  // 押せない間の「追加」は、押しを下の列へ素通りさせるため、列で受ける。
  // 押せる間はふつうに離れる(変換中に押したら、欄を空にする前に、ブラウザが変換を終えるように)。
  // カード・カテゴリの名前を書いていたなら、ふつうに離れる(離れて終えるため)。スマホでも離れる(キーボードを閉じられるように)
  function keepWriting(e: PointerEvent) {
    if (!canAdd && hasFinePointer() && document.activeElement === input) keepFocus(e);
  }

  // Ctrl+Enter(Mac は Cmd+Enter)で追加する。Enter だけなら改行
  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || isImeKey(e)) return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }
</script>

<!-- 入力欄・添付する画像・ボタンを1つの枠で囲む。入力欄は枠線を消し、枠の中で書く形にする。
     選んでいる間は、カードと同じく枠の線を濃く太く見せる(入力欄の枠線の代わりに、書いているところだと分かるように。app.css の、選んでいる間の枠)。
     ファイルを持って上に来ている間は、点線で囲む(ここに落とせると分かるように)。
     data-half-written: 書きかけ(本文か画像)があるか。その間は、ほかからメモが届いても、書く欄を動かさない(rows-in-view.ts)。
     内側の余白は、メモのカードと同じ(本文の書き出し・下の列の位置が、書く欄とカードでそろうように) -->
<form
  class={[
    "space-y-2 rounded-box border border-line bg-base-100 p-card selected-frame",
    dropZone.over && DROP_OUTLINE,
  ]}
  data-half-written={!draft.blank || undefined}
  {onsubmit}
  {@attach dropZone.attach}
  bind:this={form}
>
  <!-- 長い文章を貼ると入力欄が伸びるため、気付けるよう入力欄より上に出す -->
  <TooLongAlert what="メモ" text={draft.body} max={MAX_BODY_LENGTH} id={tooLongId} />
  <!-- 空のときは2行分の高さ(rows)。daisyUIの最低の高さ(5rem)は外す(残すと、1行の案内の下に約2行分の空きが出る)。
       カードと同じく、本文の URL に下線を引く -->
  <LinkUnderlines body={draft.body}>
    <textarea
      class="textarea textarea-ghost min-h-0 w-full"
      rows="2"
      placeholder="メモを入力…"
      aria-label="メモを入力"
      aria-keyshortcuts="Control+Enter Meta+Enter"
      {...tooLongInput(draft.body, MAX_BODY_LENGTH, tooLongId)}
      bind:this={input}
      bind:value={draft.body}
      {onkeydown}
      onpaste={onImagePaste(attach)}
      {@attach autosize}
      {@attach history.attach}></textarea>
  </LinkUnderlines>
  {#if attachments.items.length + attachments.waiting > 0}
    <!-- 枠だけの間は、中が空の並びになるため、読み上げに出さない -->
    <ul
      class="flex flex-wrap gap-2"
      aria-label="添付する画像"
      aria-hidden={attachments.items.length === 0 || undefined}
    >
      {#each attachments.items as { url }, i (url)}
        <li class="relative">
          <img class="size-16 rounded-box object-cover" src={url} alt="添付する画像{i + 1}" />
          <!-- 押すと、その画像から大きく見る(縮めた大きい画像で)。画像に重ねて押せる所を置き、縁に線を引く(カードのサムネイルと同じ) -->
          <button
            class="absolute inset-0 cursor-zoom-in rounded-box border border-line"
            type="button"
            aria-label="画像{i + 1}を拡大表示"
            onclick={() =>
              viewer.open(
                attachments.images.map(({ large }) => ({ blob: large })),
                i,
              )}
          ></button>
          <ImageRemoveButton position={i + 1} onremove={() => removeImage(i)} />
        </li>
      {/each}
      <!-- 縮め終えるのを待つ画像の枠。カードの読み終えていないサムネイルと同じ見た目にし、今縮めている画像(1枚ずつ、前から)の枠にだけ、回る印を出す -->
      {#each { length: attachments.waiting }, i}
        <li
          class="grid size-16 place-items-center rounded-box border border-line bg-base-200"
          aria-hidden="true"
        >
          {#if i === 0}<span class="loading loading-spinner loading-sm"></span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
  <ImageErrors errors={attachments.errors} />
  <ResizeStatus {attachments} />
  <!-- 一番下の列。左に画像を付けるボタンと、取り消し・やり直し、右に追加。
       追加も、指で触る端末(スマホ)では、左のボタンと同じ指で押す高さにする(app.css の touch)。
       文字が大きくて1行に収まらなければ、追加を次の行の右に回し、左のボタンも折り返す(画面の外にはみ出さないように) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="flex flex-wrap items-center gap-2" onpointerdown={keepWriting}>
    <!-- 左のボタンは間を空けずに並べる(カードと同じ。アイコンの周りに、押せる所の余白があるため) -->
    <div class="flex flex-wrap">
      <ImagePicker {attachments} onpick={attach} />
      <EditHistoryButtons {history} />
    </div>
    <button
      class="btn btn-primary btn-sm ml-auto not-pointer-fine:h-touch"
      type="submit"
      disabled={!canAdd}
      bind:this={submit}
    >
      追加
    </button>
  </div>
</form>
