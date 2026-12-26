<script lang="ts">
  import type { Memo } from "#shared/memo";
  import { syncStatus } from "../sync/sync-status.svelte";
  import EmptyMessage from "./EmptyMessage.svelte";
  import { memos } from "./memos.svelte";

  // 一覧の前に置き、メモがないことを伝える。サーバのメモを一度も受け取り終えていない間(新しい端末)は、ないとは言わず、
  // 受け取っている・受け取れていないことを伝える(メモが消えたと思われないように)。その間は、もうメモが並んでいても、その上に出す
  // (それで全部だと思われないように。途中で切れると、古いメモが何百件も並び、下に出すと見えないため)。
  // list: 並べているメモ。empty: メモがないときに伝える文言
  let { list, empty }: { list: readonly Memo[]; empty: string } = $props();

  // 受け取れていないときの文言は、送れていないときの知らせ(SyncStatus.svelte)にそろえる
  function receivingMessage(): string {
    // 訳と、更新するよう促すことは、同期の知らせが伝える
    if (syncStatus.outdated) return "メモをまだ受け取れていません。";
    if (!syncStatus.online) return "オフラインです。オンラインに復帰したら受け取ります。";
    if (syncStatus.receiveFailing) return "メモをまだ受け取れていません。自動で再度受け取ります。";
    return "メモを受け取っています。";
  }
</script>

<!-- 端末の保存から読み終えてから出す(読み込みの間に一瞬出ないように)。
     受け取り終えたときは、文言だけを替える(要素ごと替えると、選んでいた人の選択がページの頭に落ちるため) -->
{#if memos.loaded && list.length === 0}
  <EmptyMessage text={memos.received ? empty : receivingMessage()} />
{:else if memos.loaded && !memos.received}
  <p class="text-sm text-base-content/70">{receivingMessage()}</p>
{/if}
