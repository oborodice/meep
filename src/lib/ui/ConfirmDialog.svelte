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
</script>

<!-- 開いたときは「キャンセル」を選んだ状態にする(うっかり進めないように)。Esc・外側を押したときも、キャンセルと同じく閉じる -->
<dialog class="modal" aria-labelledby={titleId} bind:this={dialog} {onfocusout}>
  <div class="modal-box">
    <p id={titleId} class="wrap-break-word">{text}</p>
    <!-- 狭い画面では、2つのボタンで幅を埋める。文字を折り返さずに1行に収まれば並べ、収まらなければ(320px で「削除してサインアウト」)、縦に積む。
         上から「キャンセル」、進めるボタンの順で、Tab でたどる順と見た目の順がそろう。
         広い画面では、右に寄せて並べる。境目をメニューが横に並ぶ幅にそろえると、文字を200%にしても、広い画面ではどの確かめも1行に収まる。
         文字が大きくて1つでも幅に収まらなければ、折り返し、その分だけボタンを高くする(文字の両端が切れないように)。
         指で触る端末(スマホ)では、指で押す高さにする(app.css の touch) -->
    <div
      class="modal-action flex-wrap max-md:[&_button]:grow [&_button]:h-auto [&_button]:max-w-full [&_button]:py-1"
    >
      <!-- 中のボタンを、進めるボタンと同じ並びに置くため、囲みとしては無いものにする -->
      <form method="dialog" class="contents">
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
