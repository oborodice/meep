<script lang="ts">
  import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
  import { isBlank } from "#shared/memo";
  import { route } from "../nav/route.svelte";
  import { categoryRoute } from "../nav/routes";
  import { categories } from "./categories.svelte";

  // 新しいカテゴリの名前の入力欄。サイドバーの「カテゴリを追加」で出し、終わったら onclose で閉じてもらう。
  // onnavigate: 足したカテゴリの画面に移った後に呼ぶ(狭い画面で、引き出したサイドバーを閉じるため)
  let { onclose, onnavigate }: { onclose: () => void; onnavigate: () => void } = $props();

  let name = $state("");
  // 終えたか(Enter・Esc で終えた後に、入力欄が消えて離れた扱いになっても、もう一度は終えない)
  let done = false;

  // 初めて終えるときだけ閉じてもらい、true を返す
  function close(): boolean {
    if (done) return false;
    done = true;
    onclose();
    return true;
  }

  // 書いた名前があれば足して、その画面に移る。空ならやめる
  function finish() {
    if (!close()) return;
    if (isBlank(name)) return;
    const added = categories.add(name);
    if (!added) return;
    route.go(categoryRoute(added.id));
    onnavigate();
  }

  // Enter で足し、Esc でやめる。変換中の Enter(変換の確定)・Esc(変換の取り消し)では、足さない・やめない
  function onkeydown(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      finish();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }

  // 出したらすぐ書けるよう、入力欄を選ぶ
  function focusOnMount(input: HTMLInputElement) {
    input.focus();
  }
</script>

<!-- 外を押す・Tab で離れたときも、書いた名前は足す(打った名前が消えないように) -->
<input
  class="input input-sm w-full text-sm"
  aria-label="カテゴリの名前"
  placeholder="カテゴリの名前"
  maxlength={MAX_CATEGORY_NAME_LENGTH}
  bind:value={name}
  {onkeydown}
  onblur={finish}
  {@attach focusOnMount}
/>
