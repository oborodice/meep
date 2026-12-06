<script lang="ts">
  import { onMount, tick } from "svelte";
  import { autosize, resize } from "../autosize";
  import { isBlank, isTooLong, lengthLabel } from "#shared/memo";
  import { memos } from "./memos.svelte";

  // 書いたメモを入れるカテゴリ。省くと未分類(すべてのメモの画面)
  let { categoryId = null }: { categoryId?: string | null } = $props();

  let body = $state("");
  let input: HTMLTextAreaElement;
  const blank = $derived(isBlank(body));
  const tooLong = $derived(isTooLong(body));

  // 開いたらすぐ書けるよう、入力欄を選んでおく。
  // マウスが主の端末(PC)だけにする。スマホでは開くたびにキーボードが出て邪魔なため
  onMount(() => {
    if (matchMedia("(pointer: fine)").matches) input.focus();
  });

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    if (blank || tooLong) return;
    memos.add(body, categoryId);
    body = "";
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
  <button class="btn btn-primary" type="submit" disabled={blank || tooLong}>追加</button>
</form>
