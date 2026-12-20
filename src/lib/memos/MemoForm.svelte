<script lang="ts">
  import { hasFinePointer } from "../focus/pointer";
  import TooLongAlert, { tooLongInput } from "./TooLongAlert.svelte";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import { autosize, resize } from "../autosize";
  import { isEmptyMemo, isTooLong } from "#shared/memo";
  import { Attachments } from "../images/attach/attachments.svelte";
  import ImageErrors from "../images/attach/ImageErrors.svelte";
  import ImagePicker from "../images/attach/ImagePicker.svelte";
  import ResizeStatus from "../images/attach/ResizeStatus.svelte";
  import { onImagePaste } from "../images/attach/paste";
  import { DROP_OUTLINE, DropZone } from "../images/attach/drop.svelte";
  import ImageRemoveButton from "../images/attach/ImageRemoveButton.svelte";
  import { viewer } from "../images/viewer/viewer.svelte";
  import { memos } from "./memos.svelte";
  import { EditHistory } from "./edit-history.svelte";
  import EditHistoryButtons from "./EditHistoryButtons.svelte";
  import LinkUnderlines from "./card/LinkUnderlines.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";
  import { ShownFor } from "../shown-for.svelte";
  import { takeDraft, type Draft } from "../categories/deleted-elsewhere";

  // categoryId: 書いたメモを入れるカテゴリ。省くと未分類(全てのメモの画面)。
  // focusOnOpen: できたときに入力欄を選ぶか(App.svelte が、アプリを開いたとき・サインインしたときだけにする)
  let {
    categoryId = null,
    focusOnOpen = true,
  }: { categoryId?: string | null; focusOnOpen?: boolean } = $props();

  // 全てのメモの書く欄は、見ていたカテゴリがほかで消されて移ってきたなら、その書きかけを続ける(deleted-elsewhere.ts)。
  // 取り消しの履歴は持ち越さない(書く欄を作り直したときと同じく、受け取った本文から始める)。
  // できたときに1度だけ決める(後で categoryId が変わっても、受け取り直さない)
  const carried = untrack(() => (categoryId === null ? takeDraft() : undefined));
  let body = $state(carried?.body ?? "");
  const attachments = carried?.attachments ?? new Attachments();
  let input: HTMLTextAreaElement;
  // 本文の取り消し・やり直し。追加して本文を空にしたら、履歴を消す(次のメモの編集に持ち越さない)
  const history = new EditHistory();
  $effect(() => history.sync(body));
  const empty = $derived(isEmptyMemo(body, attachments.items.length));
  const tooLong = $derived(isTooLong(body));
  // 長すぎるときの知らせの ID(入力欄と結び付ける)
  const tooLongId = $props.id();
  // 本文が空でも、画像があれば追加できる(画像だけのメモ)。縮めている間は追加できない
  const canAdd = $derived(!empty && !tooLong && !attachments.resizing);
  // 「追加」を選んだまま押せなくなったら(画像を落として縮め始めた等)、入力欄を選ぶ。
  // disabled になると、選択がページの頭に落ちるため。押せなくする前に選ぶ
  let submit: HTMLButtonElement;
  $effect.pre(() => {
    if (!canAdd && submit && document.activeElement === submit) input.focus();
  });

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  // 書きかけを受け取ったときは、前の書く欄を選んでいたなら、端末によらず選ぶ(書いていた所に戻す)
  onMount(() => {
    if (carried?.focused || (focusOnOpen && hasFinePointer())) input.focus();
  });

  // 見ていたカテゴリが消されて移るときに、書きかけを渡す(CategoryPage.svelte)。空なら渡さない。
  // 渡した画像は、受け取る書く欄が使うため、消えるときに片付けない
  let handedOver = false;
  let form: HTMLFormElement;
  export function handOver(): Draft | undefined {
    if (isEmptyMemo(body, attachments.items.length) && !attachments.resizing) return undefined;
    handedOver = true;
    return { body, attachments, focused: form.contains(document.activeElement) };
  }

  // 追加したことの読み上げ。欄が空になり選択も残るため、読み上げでは追加できたか分からない(見える人は、新しいカードで分かる)。
  // 続けて追加したら、同じ文でも読むよう、追加ごとに入れ直す(addedCount)。
  // 同期の結果と同じ時間で消す(残すと、後で見て回ったときに、古い知らせを読むため)
  let addedCount = $state(0);
  const added = new ShownFor();
  function announceAdded() {
    addedCount++;
    added.show();
  }

  onDestroy(() => {
    if (!handedOver) attachments.dispose();
    added.hide();
  });
  // 書く欄の全体に、画像のファイルを落として付ける
  const dropZone = new DropZone((files) => void attachments.add(files));

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!canAdd) return;
    memos.add(body, categoryId, attachments.images);
    body = "";
    attachments.clear();
    announceAdded();
    // ボタンで追加すると選択がボタンに移るため、続けて書けるよう入力欄に戻す
    input.focus();
    // 空にした値が入力欄に反映されてから、高さを戻す
    await tick();
    resize(input);
  }

  // Ctrl+Enter(Mac は Cmd+Enter)で追加する。Enter だけなら改行
  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }
</script>

<!-- 入力欄・添付する画像・ボタンを1つの枠で囲む。入力欄は枠線を消し、枠の中で書く形にする。
     選んでいる間は、カードと同じく枠の線を濃く太く見せる(入力欄の枠線の代わりに、書いているところだと分かるように。app.css の selected-frame)。
     ファイルを持って上に来ている間は、点線で囲む(ここに落とせると分かるように)。
     内側の余白は、メモのカードと同じ(16px。本文の書き出し・下の列の位置が、書く欄とカードでそろうように) -->
<form
  class={[
    "space-y-2 rounded-box border border-line bg-base-100 p-4 selected-frame",
    dropZone.over && DROP_OUTLINE,
  ]}
  {onsubmit}
  {@attach dropZone.attach}
  bind:this={form}
>
  <!-- 長い文章を貼ると入力欄が伸びるため、気付けるよう入力欄より上に出す -->
  <TooLongAlert {body} id={tooLongId} />
  <!-- 空のときは2行分の高さ(rows)。daisyUIの最低の高さ(5rem)は外す(残すと、1行の案内の下に約2行分の空きが出る)。
       カードと同じく、本文の URL に下線を引く -->
  <LinkUnderlines {body}>
    <textarea
      class="textarea textarea-ghost min-h-0 w-full"
      rows="2"
      placeholder="メモを入力…"
      aria-label="メモを入力"
      aria-keyshortcuts="Control+Enter Meta+Enter"
      {...tooLongInput(body, tooLongId)}
      bind:this={input}
      bind:value={body}
      {onkeydown}
      onpaste={onImagePaste((files) => void attachments.add(files))}
      {@attach autosize}
      {@attach history.attach}></textarea>
  </LinkUnderlines>
  {#if attachments.items.length > 0}
    <ul class="flex flex-wrap gap-2" aria-label="添付する画像">
      {#each attachments.items as { url }, i (url)}
        <li class="relative">
          <img class="size-16 rounded-box object-cover" src={url} alt="添付する画像{i + 1}" />
          <!-- 押すと、その画像から大きく見る(縮めた大きい画像で)。画像に重ねて押せる所を置く(カードのサムネイルと同じ) -->
          <button
            class="absolute inset-0 cursor-zoom-in rounded-box"
            type="button"
            aria-label="画像{i + 1}を拡大表示"
            onclick={() =>
              viewer.open(
                attachments.images.map(({ large }) => ({ blob: large })),
                i,
              )}
          ></button>
          <ImageRemoveButton n={i + 1} onclick={() => attachments.remove(i)} />
        </li>
      {/each}
    </ul>
  {/if}
  <ImageErrors errors={attachments.errors} />
  <ResizeStatus {attachments} />
  <LiveRegion shown={added.shown} class="sr-only">
    {#key addedCount}<span>追加しました。</span>{/key}
  </LiveRegion>
  <!-- 一番下の列。左に画像を付けるボタンと、取り消し・やり直し、右に追加 -->
  <div class="flex items-center gap-2">
    <!-- 左のボタンは間を空けずに並べる(カードと同じ。アイコンの周りに、押せる所の余白があるため) -->
    <div class="flex">
      <ImagePicker {attachments} onpick={(files) => void attachments.add(files)} />
      <EditHistoryButtons {history} />
    </div>
    <button
      class="btn btn-primary btn-sm ml-auto"
      type="submit"
      disabled={!canAdd}
      bind:this={submit}
    >
      追加
    </button>
  </div>
</form>
