<script lang="ts">
  import { route } from "../nav/route.svelte";
  import { categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";
  import CategoryNameInput from "./CategoryNameInput.svelte";

  // 新しいカテゴリの名前の入力欄。サイドバーの「カテゴリを追加」で出し、終わったら onclose で閉じてもらう。
  // onclose には、足したカテゴリの ID(足さなかったら null)と、キー(Enter・Esc)で終えたかを渡す
  // (キーで終えたら、サイドバーが次に選ぶ場所を決める。入力欄は閉じると消えるため)。
  // onnavigate: 足したカテゴリの画面に移った後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let {
    onclose,
    onnavigate,
  }: { onclose: (added: string | null, byKey: boolean) => void; onnavigate: () => void } = $props();

  // 書いた名前があれば足して、その画面に移る。やめた・空なら閉じるだけ
  function onfinish(name: string | null, byKey: boolean) {
    const added = name === null ? undefined : categories.add(name);
    onclose(added?.id ?? null, byKey);
    if (!added) return;
    route.go(categoryRoute(added.id));
    onnavigate();
  }
</script>

<CategoryNameInput {onfinish} />
