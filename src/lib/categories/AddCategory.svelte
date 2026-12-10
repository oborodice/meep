<script lang="ts">
  import { route } from "../nav/route.svelte";
  import { categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";
  import CategoryNameInput from "./CategoryNameInput.svelte";

  // 新しいカテゴリの名前の入力欄。サイドバーの「カテゴリを追加」で出し、終わったら onclose で閉じてもらう。
  // onnavigate: 足したカテゴリの画面に移った後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let { onclose, onnavigate }: { onclose: () => void; onnavigate: () => void } = $props();

  // 書いた名前があれば足して、その画面に移る。やめた・空なら閉じるだけ
  function onfinish(name: string | null) {
    onclose();
    if (name === null) return;
    const added = categories.add(name);
    if (!added) return;
    route.go(categoryRoute(added.id));
    onnavigate();
  }
</script>

<CategoryNameInput {onfinish} />
