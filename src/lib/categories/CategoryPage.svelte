<script lang="ts">
  import { inCategory } from "#shared/memo";
  import { focusIfLost } from "../focus/lost-focus";
  import MemoForm from "../memos/MemoForm.svelte";
  import MemoList from "../memos/MemoList.svelte";
  import { memos } from "../memos/memos.svelte";
  import { route } from "../nav/route.svelte";
  import { ALL } from "../nav/routes";
  import { categories } from "./categories.svelte";

  let { id, focusOnOpen }: { id: string; focusOnOpen?: boolean } = $props();

  const current = $derived(categories.get(id));
  // そのカテゴリに今入っているメモ(ゴミ箱の外)。書いた時刻の新しい順
  const list = $derived(inCategory(memos.list, id, categories.ids));

  // ないカテゴリ(消された・打ち間違い)なら、全てのメモに移し、URL も直す(戻るで、ないカテゴリに戻らないように)。
  // 端末の保存から読み終えるまでは、まだないとは言えないため待つ。開いている間にほかで消されたときも、ここで移る
  $effect(() => {
    if (categories.loaded && !current) route.replace(ALL);
  });

  // 中身(書く欄・カード)を選んでいる間に消えたなら、移った先の見出しを選ぶ。
  // 消える前(画面を書き換える前)に確かめる
  $effect.pre(() => {
    if (
      categories.loaded &&
      !current &&
      document.querySelector("main")?.contains(document.activeElement)
    )
      void focusIfLost();
  });
</script>

{#if current}
  <MemoForm categoryId={id} {focusOnOpen} />
  <MemoList {list} empty="このカテゴリにメモはありません。上の欄から追加すると、ここに入ります。" />
{/if}
