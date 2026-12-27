<script lang="ts">
  import { inCategory } from "#shared/memo";
  import { focusIfLost } from "../focus/lost-focus";
  import MemoForm from "../memos/MemoForm.svelte";
  import MemoList from "../memos/MemoList.svelte";
  import { memos } from "../memos/memos.svelte";
  import { route } from "../nav/route.svelte";
  import { ALL, categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";
  import { leaveDeletedCategory } from "./deleted-elsewhere";

  let { id, focusOnOpen }: { id: string; focusOnOpen?: boolean } = $props();

  const current = $derived(categories.get(id));
  // そのカテゴリに今入っているメモ(ゴミ箱の外)。書いた時刻の新しい順
  const list = $derived(inCategory(memos.list, id, categories.ids));

  // ないカテゴリ(消された・打ち間違い)なら、全てのメモに移し、URL も直す(戻るで、ないカテゴリに戻らないように)。
  // まだ届いていないだけかもしれない間は、移らずに待つ(categories.missing)。開いている間にほかで消されたときも、ここで移る
  const missing = $derived(categories.missing(id));
  $effect(() => {
    if (missing) route.replace(ALL);
  });

  // 開いている間にほかで消されたら、選んでいた所を全てのメモの書く欄に渡し、移った訳を読み上げる(deleted-elsewhere.ts)。
  // 書きかけは、渡さなくても全てのメモの書く欄に出る(drafts.svelte.ts)。
  // 書く欄がないとき(ないカテゴリを開いた)・自分で消して、もう全てのメモに移っているときは伝えない。
  // 中身(書く欄・カード)を選んでいたなら、移った先の見出しを選ぶ(書いている途中だったなら、書く欄が選び直す)。
  // 消える前(画面を書き換える前)に確かめる
  let form: MemoForm | undefined = $state();
  $effect.pre(() => {
    if (!missing) return;
    if (form && route.is(categoryRoute(id))) leaveDeletedCategory(form.handOverFocus());
    if (document.querySelector("main")?.contains(document.activeElement)) void focusIfLost();
  });
</script>

{#if current}
  <MemoForm categoryId={id} {focusOnOpen} bind:this={form} />
  <MemoList {list} empty="このカテゴリにメモはありません。上の欄から追加すると、ここに入ります。" />
{/if}
