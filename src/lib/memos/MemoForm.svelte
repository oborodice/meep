<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { autosize, resize } from "../autosize";
  import { isBlank, isTooLong, lengthLabel } from "#shared/memo";
  import { Attachments } from "../images/attachments.svelte";
  import { memos } from "./memos.svelte";

  // 書いたメモを入れるカテゴリ。省くと未分類(すべてのメモの画面)
  let { categoryId = null }: { categoryId?: string | null } = $props();

  let body = $state("");
  const attachments = new Attachments();
  let input: HTMLTextAreaElement;
  let fileInput: HTMLInputElement;
  const blank = $derived(isBlank(body));
  const tooLong = $derived(isTooLong(body));
  // 本文が空でも、画像があれば追加できる(画像だけのメモ)。縮めている間は追加できない
  const canAdd = $derived(
    (!blank || attachments.items.length > 0) && !tooLong && !attachments.resizing,
  );

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  onMount(() => {
    if (matchMedia("(pointer: fine)").matches) input.focus();
  });

  onDestroy(() => attachments.dispose());

  function onchange(e: Event & { currentTarget: HTMLInputElement }) {
    const files = [...(e.currentTarget.files ?? [])];
    // 同じファイルをもう一度選べるように、選んだものを空にする
    e.currentTarget.value = "";
    void attachments.add(files);
  }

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

<form class="space-y-2" {onsubmit}>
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
    {@attach autosize}></textarea>
  {#if attachments.items.length > 0}
    <ul class="flex flex-wrap gap-2" aria-label="付ける画像">
      {#each attachments.items as { url }, i (url)}
        <li class="relative">
          <img class="size-16 rounded-box object-cover" src={url} alt="付ける画像{i + 1}" />
          <button
            class="btn btn-circle btn-xs absolute -top-2 -right-2"
            type="button"
            aria-label="画像{i + 1}を外す"
            onclick={() => attachments.remove(i)}
          >
            ×
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  {#if attachments.errors.length > 0}
    <ul class="text-sm text-error" role="alert">
      {#each attachments.errors as message, i (i)}
        <li>{message}</li>
      {/each}
    </ul>
  {/if}
  <div class="flex items-center gap-2">
    <button class="btn btn-primary" type="submit" disabled={!canAdd}>追加</button>
    <!-- ファイルを選ぶ欄は隠し、ボタンから開く(隠した欄には Tab で移れないため、キーボードでも押せるボタンにする) -->
    <button
      class="btn btn-ghost"
      type="button"
      disabled={!attachments.canPick}
      onclick={() => fileInput.click()}
    >
      画像を付ける
    </button>
    <input
      class="hidden"
      type="file"
      accept="image/*"
      multiple
      aria-label="付ける画像のファイル"
      disabled={!attachments.canPick}
      bind:this={fileInput}
      {onchange}
    />
    {#if attachments.resizing}
      <span class="text-sm" role="status">画像を縮めています…</span>
    {/if}
  </div>
</form>
