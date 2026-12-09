<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { autosize, resize } from "../autosize";
  import { isEmptyMemo, isTooLong, lengthLabel } from "#shared/memo";
  import { Attachments } from "../images/attach/attachments.svelte";
  import ImageErrors from "../images/attach/ImageErrors.svelte";
  import ImagePicker from "../images/attach/ImagePicker.svelte";
  import { onImagePaste } from "../images/attach/paste";
  import { DROP_OUTLINE, DropZone } from "../images/attach/drop.svelte";
  import ImageRemoveButton from "../images/attach/ImageRemoveButton.svelte";
  import { memos } from "./memos.svelte";

  // 書いたメモを入れるカテゴリ。省くと未分類(すべてのメモの画面)
  let { categoryId = null }: { categoryId?: string | null } = $props();

  let body = $state("");
  const attachments = new Attachments();
  let input: HTMLTextAreaElement;
  const empty = $derived(isEmptyMemo(body, attachments.items.length));
  const tooLong = $derived(isTooLong(body));
  // 本文が空でも、画像があれば追加できる(画像だけのメモ)。縮めている間は追加できない
  const canAdd = $derived(!empty && !tooLong && !attachments.resizing);

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  onMount(() => {
    if (matchMedia("(pointer: fine)").matches) input.focus();
  });

  onDestroy(() => attachments.dispose());
  // 書く欄の全体に、画像のファイルを落として付ける
  const dropZone = new DropZone((files) => void attachments.add(files));

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!canAdd) return;
    memos.add(body, categoryId, attachments.images);
    body = "";
    attachments.clear();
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

<!-- ファイルを持って上に来ている間は、点線で囲む(ここに落とせると分かるように) -->
<form
  class={["space-y-2 rounded-box", dropZone.over && [DROP_OUTLINE, "outline-offset-4"]]}
  {onsubmit}
  {@attach dropZone.attach}
>
  <!-- 長い文章を貼ると入力欄が伸びるため、気付けるよう入力欄より上に出す -->
  {#if tooLong}
    <p class="text-sm text-error" role="alert">長すぎます({lengthLabel(body)})。短くしてください</p>
  {/if}
  <textarea
    class="textarea w-full"
    rows="2"
    placeholder="メモを入力…"
    aria-label="メモを入力"
    bind:this={input}
    bind:value={body}
    {onkeydown}
    onpaste={onImagePaste((files) => void attachments.add(files))}
    {@attach autosize}></textarea>
  {#if attachments.items.length > 0}
    <ul class="flex flex-wrap gap-2" aria-label="付ける画像">
      {#each attachments.items as { url }, i (url)}
        <li class="relative">
          <img class="size-16 rounded-box object-cover" src={url} alt="付ける画像{i + 1}" />
          <ImageRemoveButton n={i + 1} onclick={() => attachments.remove(i)} />
        </li>
      {/each}
    </ul>
  {/if}
  <ImageErrors errors={attachments.errors} />
  <div class="flex items-center gap-2">
    <button class="btn btn-primary" type="submit" disabled={!canAdd}>追加</button>
    <ImagePicker {attachments} onpick={(files) => void attachments.add(files)} />
  </div>
</form>
