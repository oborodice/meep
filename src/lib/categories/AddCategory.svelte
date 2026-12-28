<script lang="ts">
  import { route } from "../nav/route.svelte";
  import { categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";
  import CategoryNameInput from "./CategoryNameInput.svelte";
  import { announce } from "../ui/Announcer.svelte";

  // 新しいカテゴリの名前の入力欄。サイドバーの「カテゴリを追加」で出し、終わったら onfinish で閉じてもらう。
  // onfinish には、足したカテゴリの ID(足さなかったら null)と、キー(Enter・Esc)で終えたかを渡す
  // (キーで終えたら、サイドバーが次に選ぶ場所を決める。入力欄は閉じると消えるため)。
  // onnavigate: Enter で足したカテゴリの画面に移った後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let {
    onfinish,
    onnavigate,
  }: { onfinish: (added: string | null, byKey: boolean) => void; onnavigate: () => void } =
    $props();

  // 書いた名前があれば足し、Enter で終えたらその画面に移る。やめた・空なら閉じるだけ。
  // 離れて終えたときは、足すだけで移らない(Tab・外を押して離れただけで画面が変わると、思わぬ所に飛ばされるため)
  function finish(name: string | null, byKey: boolean) {
    const added = name === null ? undefined : categories.add(name);
    onfinish(added?.id ?? null, byKey);
    if (!added) return;
    if (!byKey) {
      // 読み上げでは、離れた先を読むだけで、足したことが分からないため(Enter では、移った画面の名前を読む)
      announce("カテゴリを追加しました。");
      return;
    }
    route.go(categoryRoute(added.id));
    onnavigate();
  }
</script>

<CategoryNameInput onfinish={finish} />
