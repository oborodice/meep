<script lang="ts">
  import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
  import { isBlank } from "#shared/text";
  import { isImeKey } from "../ime";
  import LiveRegion from "../ui/LiveRegion.svelte";

  // カテゴリの名前の入力欄。サイドバーの行の中で、カテゴリを足すときと、名前を変えるときに使う。
  // initial: 初めに入れておく名前(変えるときは今の名前)。
  // onfinish: 終えたときに1回だけ呼ぶ。name は書いた名前で、やめた(Esc)・空(空白だけ)なら null。
  // byKey は、Enter・Esc で終えたか(離れて終えたときは false。キーで終えたら、選択を戻す先を決めてもらうため)
  let {
    initial = "",
    onfinish,
  }: { initial?: string; onfinish: (name: string | null, byKey: boolean) => void } = $props();

  // 初めの名前は、出したときの値だけを使う(書いている途中に、ほかの端末で名前が変わっても、書いた名前を消さない)
  // svelte-ignore state_referenced_locally
  let name = $state(initial);
  // 上限を伝えるか。maxlength で切れた続きは、欄が狭くて気付けないため、伝える。
  // 1文字手前から伝えるのは、2文字と数える絵文字等が、半分では入らず、手前で切れることがあるため
  const nearLimit = $derived(name.length >= MAX_CATEGORY_NAME_LENGTH - 1);
  const limitId = $props.id();
  // 終えたか(Enter・Esc で終えた後に、入力欄が消えて離れた扱いになっても、もう一度は終えない)
  let done = false;

  function finish(cancel: boolean, byKey: boolean) {
    if (done) return;
    done = true;
    onfinish(cancel || isBlank(name) ? null : name, byKey);
  }

  // Enter で終え、Esc でやめる。変換中の Enter(変換の確定)・Esc(変換の取り消し)では、終えない・やめない
  function onkeydown(e: KeyboardEvent) {
    if (isImeKey(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      finish(false, true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(true, true);
    }
  }

  // ほかのアプリ・タブに移って離れたときは、終えずに入力欄を残す(戻るとブラウザがこの入力欄を選び直し、続きを書けるように。
  // 終えると、書きかけの名前で足したり変えたりし、入力欄も消えるため)
  function onblur() {
    if (!document.hasFocus() || document.visibilityState === "hidden") return;
    finish(false, false);
  }

  // 出したらすぐ書けるよう、入力欄を選び、入れておいた名前を全部選ぶ(打てば置き換わり、矢印キーで直すこともできる)
  function focusOnMount(input: HTMLInputElement) {
    input.focus();
    input.select();
  }
</script>

<!-- ページの中で、外を押す・Tab で離れたときも、書いた名前で終える(打った名前が消えないように)。
     サイドバーの一覧(daisyUI の一覧の形)の中に置くため、一覧の項目の見た目が付かないよう、形と色を決めておく。
     決めないと、マウスを乗せると指の形になり(押している間だけ文字を書く形に戻り、離すと指に戻っていた)、
     押している間は今の画面の項目と同じ濃い背景になり(続けて押すとちらついた)、選んでいる間は背景が薄く灰色になる。
     文字は、サイドバーの行(14px)より大きい16px(入力欄の決まり。app.css)。
     高さはサイドバーの行にそろえる(名前を書き始めても、下の行が動かないように)。指で触る端末では、行と同じく高くする。
     画面の下の端で選んだときも、下に重ねる知らせが見えるように、その分(scroll-mb-8)を空けて送る -->
<input
  class="input input-sm w-full scroll-mb-8 cursor-text bg-base-100 text-base-content not-pointer-fine:min-h-touch"
  aria-label="カテゴリの名前"
  placeholder="カテゴリの名前"
  maxlength={MAX_CATEGORY_NAME_LENGTH}
  aria-describedby={nearLimit ? limitId : undefined}
  bind:value={name}
  {onkeydown}
  {onblur}
  {@attach focusOnMount}
/>
<!-- 下の行に重ねて出す(下の行を動かすと、押して欄から離れたときに行が戻り、押した所がずれるため)。押しは下の行へ通す。
     p-0 は、一覧の項目に付く余白を消す。見た目は、アイコンの吹き出し(tooltip.ts)とそろえる -->
<LiveRegion shown={nearLimit} class="pointer-events-none absolute top-full left-0 z-10 p-0">
  <p
    id={limitId}
    class="rounded-box border border-line bg-base-200 px-2 py-0.5 text-sm text-base-content shadow-sm"
  >
    名前は{MAX_CATEGORY_NAME_LENGTH}文字までです。
  </p>
</LiveRegion>
