<script lang="ts">
  import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
  import { isBlank, isOverLimit } from "#shared/text";
  import { afterPress } from "../focus/after-press";
  import { isImeKey } from "../ime";
  import { dialogOpen } from "../ui/open-dialogs";
  import TooLongAlert, { tooLongInput } from "../ui/TooLongAlert.svelte";
  import { normalizeCategoryName } from "./category-name";

  // カテゴリの名前の入力欄。サイドバーの行の中で、カテゴリを足すときと、名前を変えるときに使う。
  // initial: 初めに入れておく名前(変えるときは今の名前)。
  // onfinish: 終えたときに1回だけ呼ぶ。name は書いた名前で、やめた(Esc)・空(空白だけ)・初めの名前のままなら null。
  // 名前が長すぎる間は、Enter でも離れても終えず、書いた名前を残す(切った名前で保存せず、書いた名前も消さないように)。
  // byKey は、Enter・Esc で終えたか(離れて終えたときは false。キーで終えたら、選択を戻す先を決めてもらうため)
  let {
    initial = "",
    onfinish,
  }: { initial?: string; onfinish: (name: string | null, byKey: boolean) => void } = $props();

  // 初めの名前は、出したときの値だけを使う(書いている途中に、ほかの端末で名前が変わっても、書いた名前を消さない)
  // svelte-ignore state_referenced_locally
  const openedName = normalizeCategoryName(initial);
  // svelte-ignore state_referenced_locally
  let name = $state(initial);
  // 保存する形にした名前。長さはこれで数える(ここで認めた名前を、保存するときとサーバが断らないように)
  const normalized = $derived(normalizeCategoryName(name));
  const tooLong = $derived(isOverLimit(normalized, MAX_CATEGORY_NAME_LENGTH));
  const tooLongId = $props.id();
  // 終えたか(Enter・Esc で終えた後に、入力欄が消えて離れた扱いになっても、もう一度は終えない)
  let done = false;

  function finish(cancel: boolean, byKey: boolean) {
    if (done || (tooLong && !cancel)) return;
    done = true;
    // 初めの名前のままなら渡さない(書いている間にほかの端末で変わった名前を、開いたときの名前に戻さないように)
    onfinish(cancel || isBlank(name) || normalized === openedName ? null : name, byKey);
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

  function isHidden(input: HTMLInputElement): boolean {
    return !input.checkVisibility({ visibilityProperty: true });
  }

  // サイドバーを横に並べる広い画面か(境目は AppShell.svelte と同じ)
  const wide = matchMedia("(min-width: 48rem)");
  // 最後に欄が見えていたとき、広い画面だったか。今と違えば、境目をまたいで隠れたと分かる。
  // 境目をまたいだ知らせ(change)だけでは決めない。動きを減らす設定では、選択が外れるのが、知らせより先のことがあるため
  let wideWhenShown = wide.matches;
  // 境目をまたいでも、2回描画した後にまだ見えていれば、覚え直す(サイドバーごと隠れるなら、それまでに隠れるため)。
  // 隠れたら、また選ぶまで覚え直さない(選択が外れるのは、端末が忙しいと、もっと後になるため)
  function watchCrossing(input: HTMLInputElement) {
    const rememberIfShown = () => {
      if (!isHidden(input)) wideWhenShown = wide.matches;
    };
    const onchange = () => requestAnimationFrame(() => requestAnimationFrame(rememberIfShown));
    wide.addEventListener("change", onchange);
    return () => wide.removeEventListener("change", onchange);
  }

  // 画面が変わって離れたか: サインイン画面に替わって止まった(inert)・確かめの画面が開いた・
  // 窓の幅や向きが変わり、サイドバーごと隠れた(ほかのときに隠れたなら、利用者がサイドバーを閉じたため、離れたとみなす)。
  // 逆に、押した・Tab を使ったかでは決めない。iPhone のキーボードの「完了」や、読み上げソフトで離れると、どちらも来ないため。
  function takenAway(input: HTMLInputElement): boolean {
    if (input.closest("[inert]") || dialogOpen()) return true;
    return wide.matches !== wideWhenShown && isHidden(input);
  }

  // ほかのアプリ・タブに移って離れたときは、終えずに入力欄を残す(戻るとブラウザがこの入力欄を選び直し、続きを書けるように。
  // 終えると、書きかけの名前で足したり変えたりし、入力欄も消えるため)
  // 利用者が離れたのではなく、画面が変わって離れたときも、同じく残す(書きかけの名前が、全ての端末に届かないように)。
  // ほかの所を押して離れたなら、押し終えてから終える(足した名前の行が並びに入って、押した下の行がずれるため。after-press.ts)。
  // blur ではなく focusout で受ける。blur では、終えて欄が消えた後に focusout が続き、サイドバーごと隠れたときに、
  // AppShell.svelte が、選択が外れたことに気付けない(選択がページの頭に落ちる)ため
  function onfocusout(e: FocusEvent & { currentTarget: HTMLInputElement }) {
    if (!document.hasFocus() || document.visibilityState === "hidden") return;
    if (takenAway(e.currentTarget)) return;
    afterPress(() => finish(false, false));
  }

  // 出したらすぐ書けるよう、入力欄を選び、入れておいた名前を全部選ぶ(打てば置き換わり、矢印キーで直すこともできる)
  function focusOnMount(input: HTMLInputElement) {
    input.focus();
    input.select();
  }
</script>

<!-- ページの中で、外を押す・Tab で離れたときも、書いた名前で終える(打った名前が消えないように。長すぎる間は終えず、欄を残す)。
     サイドバーの一覧(daisyUI の一覧の形)の中に置くため、一覧の項目の見た目が付かないよう、形と色を決めておく。
     決めないと、マウスを乗せると指の形になり(押している間だけ文字を書く形に戻り、離すと指に戻っていた)、
     押している間は今の画面の項目と同じ濃い背景になり(続けて押すとちらついた)、選んでいる間は背景が薄く灰色になる。
     文字は、サイドバーの行(14px)より大きい16px(入力欄の決まり。app.css)。
     高さはサイドバーの行にそろえる(名前を書き始めても、下の行が動かないように)。指で触る端末では、行と同じく高くする。
     読み上げの名前には、変えるカテゴリの、開いたときの名前も入れる(長すぎる名前の欄が残り、欄が2つ以上あっても、どれの名前か分かるように)。
     画面の下の端で選んだときも、下に重ねる知らせが見えるように、その分を空けて送る(ふつうは2行まで。
     窓が文字の大きさに比べて狭ければ(app.css の bar)、4行まで) -->
<input
  class="input input-sm w-full scroll-mb-12 max-bar:scroll-mb-22 cursor-text bg-base-100 text-base-content not-pointer-fine:min-h-touch"
  aria-label={`カテゴリの名前${openedName && `「${openedName}」`}`}
  placeholder="カテゴリの名前"
  {...tooLongInput(normalized, MAX_CATEGORY_NAME_LENGTH, tooLongId)}
  bind:value={name}
  {onkeydown}
  onfocus={() => (wideWhenShown = wide.matches)}
  {onfocusout}
  {@attach focusOnMount}
  {@attach watchCrossing}
/>
<!-- 長すぎるときの知らせ。下の行に重ねて出す(下の行を動かすと、直して消えたときや、下の行を押そうとしたときに、押す所がずれるため)。
     押しは下の行へ通す。枠・背景・角の丸み・影は、アイコンの吹き出し(tooltip.ts)とそろえる。
     出していない間は、一覧の項目に付く余白も消し、何も見えないようにする -->
<div
  class={[
    "pointer-events-none absolute top-full left-0 z-10",
    tooLong ? "rounded-box border border-line bg-base-200 px-2 py-0.5 shadow-sm" : "p-0",
  ]}
>
  <TooLongAlert what="名前" text={normalized} max={MAX_CATEGORY_NAME_LENGTH} id={tooLongId} />
</div>
