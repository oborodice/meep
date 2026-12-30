<script lang="ts">
  import { closeWhenOutdated } from "../sync/close-when-outdated.svelte";

  // 取り消せない・大きな操作の前に出す確かめの画面。open() で開く。
  // message: 確かめる文言(画面の名前として読み上げる)。開くときに読む。confirmLabel: 進めるボタンの名前。onconfirm: 進めたときの処理。
  let {
    message,
    confirmLabel,
    onconfirm,
  }: {
    message: string;
    confirmLabel: string;
    onconfirm: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let cancelButton: HTMLButtonElement;
  const titleId = $props.id();

  // 画面が古くなったら閉じる。開いた所(ゴミ箱のカード・サイドバーのカテゴリ)が止まると、押せないまま後ろの更新ボタンも覆うためでもある
  // (AppShell.svelte)。サインアウトの確かめも閉じるが、止めない所のため、また開ける
  closeWhenOutdated(() => dialog);

  // 開いたときの文言。開いている間に元の値が変わっても(ほかの端末から、中のメモ・新しい本文や画像が届いた等)、替えない。
  // 開いているのは短い間で、替えると、前の文を読んで押した手を止める・読み上げに伝え直すことまで要るため。進めれば、届いたものも一緒に消える(カテゴリの中のメモは、ゴミ箱に移る)
  let text = $state("");

  export function open(): void {
    text = message;
    dialog.inert = false;
    dialog.showModal();
    // Safari は、閉じている間 daisyUI のダイアログの形で隠れていた見た目のまま選ぶ先を探し、何も選ばないため、自分で選ぶ
    cancelButton.focus();
  }

  function confirm() {
    onconfirm();
    dialog.close();
  }

  // 閉じて消えていく間に Tab で中のボタンを選ぶと、消えたときに選択がページの頭に落ちるため、選べなくする。
  // 閉じた知らせ(close)では遅い。後から届くため、待っていた Tab が先に中へ入る。ブラウザは、閉じるとその場で選択を開いた所に戻すため、
  // 選択が外へ出たときに見る。開いた所が隠れていて戻れなければ、選択は中に残り、消えたときに AppShell.svelte が選び直す
  function onfocusout({ relatedTarget }: FocusEvent) {
    // 中で移っただけなら、選択はまだ中にある
    if (relatedTarget instanceof Node && dialog.contains(relatedTarget)) return;
    dialog.inert = !dialog.open;
  }

  // 2つのボタンが、文字を折り返さずに1行に並ぶか。並ばなければ、どちらも幅いっぱいにして縦に積む
  let stacked = $state(false);

  // ボタンの文字を折り返さないときの幅(文字の幅と、左右の余白・枠)。積んで幅いっぱいにしていても測れるよう、文字から測る。
  // 積んで文字を折り返している間は、折り返した幅になる。それでも行は幅のほとんどを埋め、もう1つのボタンは横に入らないため、積んだままになる
  function naturalWidth(button: HTMLElement): number {
    const text = document.createRange();
    text.selectNodeContents(button);
    const style = getComputedStyle(button);
    return (
      text.getBoundingClientRect().width +
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight) +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.borderRightWidth)
    );
  }

  // 並べる所の幅が変わったとき(開いた・画面の幅が変わった)と、ボタンの名前が変わったときに測り直す。
  // 幅は CSS だけでは決められない(1行に並ぶかは、ボタンの名前の長さで変わる)ため、測る
  function fitActions(actions: HTMLElement) {
    void confirmLabel;
    const measure = () => {
      if (actions.clientWidth === 0) return;
      const buttons = [...actions.querySelectorAll<HTMLElement>("button")];
      const gap = parseFloat(getComputedStyle(actions).columnGap);
      const needed = buttons.reduce((sum, button) => sum + naturalWidth(button), 0) + gap;
      stacked = Math.ceil(needed) > actions.clientWidth;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(actions);
    return () => observer.disconnect();
  }
</script>

<!-- 開いたときは「キャンセル」を選んだ状態にする(うっかり進めないように)。Esc・外側を押したときも、キャンセルと同じく閉じる -->
<dialog class="modal" aria-labelledby={titleId} bind:this={dialog} {onfocusout}>
  <div class="modal-box">
    <p id={titleId} class="wrap-break-word">{text}</p>
    <!-- 並べている間は、ボタンの文字を折り返さない。2つが1行に収まらない狭い画面(320px で「削除してサインアウト」)では、どちらも幅いっぱいにして
         縦に積む。上から「キャンセル」、進めるボタンの順にし、Tab でたどる順と見た目の順をそろえる。
         前は「キャンセル」が縮められて2行に折れ、ボタンの高さからはみ出していた。
         積んでも文字が大きくて収まらなければ、折り返し、その分だけボタンを高くする(文字の両端が切れないように)。
         指で触る端末(スマホ)では、指で押す高さにする(app.css の touch) -->
    <div
      class={[
        "modal-action",
        stacked
          ? "flex-col [&_button]:h-auto [&_button]:w-full [&_button]:py-1"
          : "[&_button]:whitespace-nowrap",
      ]}
      {@attach fitActions}
    >
      <form method="dialog">
        <button
          class="btn min-h-(--size) button-frame not-pointer-fine:min-h-touch"
          bind:this={cancelButton}
        >
          キャンセル
        </button>
      </form>
      <button
        class="btn min-h-(--size) btn-error not-pointer-fine:min-h-touch"
        type="button"
        onclick={confirm}
      >
        {confirmLabel}
      </button>
    </div>
  </div>
  <!-- 外側を押して閉じるための所(daisyUI)。Tab では止まらないが、読み上げで見て回ると出てくるため、読み上げにも出さない
       (閉じるのは Esc・キャンセルでできる) -->
  <form method="dialog" class="modal-backdrop" aria-hidden="true">
    <button tabindex="-1">閉じる</button>
  </form>
</dialog>
