<script lang="ts">
  import MemoForm from "../memos/MemoForm.svelte";
  import MemoList from "../memos/MemoList.svelte";
  import { memos } from "../memos/memos.svelte";
  import { route } from "../nav/route.svelte";
  import { ALL } from "../nav/routes";
  import { categories } from "./categories.svelte";

  let { id }: { id: string } = $props();

  const current = $derived(categories.get(id));
  const list = $derived(memos.inCategory(id));

  // ないカテゴリ(消された・打ち間違い)なら、すべてのメモに移し、URL も直す(戻るで、ないカテゴリに戻らないように)。
  // 端末の保存から読み終えるまでは、まだないとは言えないため待つ。開いている間にほかで消されたときも、ここで移る
  $effect(() => {
    if (categories.loaded && !current) route.replace(ALL);
  });
</script>

{#if current}
  <!-- 上の列とサイドバーでは長い名前が切れるため、ここで折り返して全体を出す -->
  <h2 class="text-lg font-bold wrap-break-word">{current.name}</h2>
  <MemoForm categoryId={id} />
  <MemoList {list} empty="このカテゴリにメモはありません。上の欄に書くと、ここに入ります" />
{/if}
