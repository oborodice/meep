<script module lang="ts">
  import { SECOND_MS } from "#shared/time";

  // 開いている間に文が変わってから、進めるボタンを押せるようにするまでの時間。変わる前の文を読んで押した手で、進めないように。
  // Firefox が、安全に関わる確かめのダイアログ(ほかのアプリを開く許可等)のボタンを、出した直後に押せなくしておく時間(security.dialog_enable_delay)に合わせる
  export const REREAD_MS = SECOND_MS;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { ShownFor } from "../shown-for.svelte";
  import { closeWhenOutdated } from "../sync/close-when-outdated.svelte";
  import LiveRegion from "./LiveRegion.svelte";
  import { releasePopover, showModalInPopover } from "./modal-in-popover";

  // 取り消せない・大きな操作の前に出す確かめの画面。open() で開く。
  // message: 確かめる文言(画面の名前として読み上げる)。開いている間だけ読む(閉じている間は、数え直さない)。confirmLabel: 進めるボタンの名前。onconfirm: 進めたときの処理。
  // oncancel: 進めずに閉じたときの処理(キャンセル・Esc・外側を押した・画面が古くなって閉じた)
  let {
    message,
    confirmLabel,
    onconfirm,
    oncancel,
  }: {
    message: string;
    confirmLabel: string;
    onconfirm: () => void;
    oncancel?: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let cancelButton: HTMLButtonElement;
  const titleId = $props.id();

  // 画面が古くなったら閉じる。開いた所(ゴミ箱のカード・サイドバーのカテゴリ)が止まると、押せないまま後ろの更新ボタンも覆うためでもある
  // (AppShell.svelte)。サインアウトの確かめも閉じるが、止めない所のため、また開ける
  closeWhenOutdated(() => dialog);

  // 出している文。閉じたら、最後の文のままにする(消えていく間に変わらないように)
  let text = $state("");
  let opened = $state(false);
  // 開いてから、閉じた知らせを受けるまで(opened は、進めるボタンを押したときに、先に終わる)
  let asking = false;

  export function open(): void {
    asking = true;
    text = message;
    opened = true;
    showModalInPopover(dialog);
    // Safari は、閉じている間 daisyUI のダイアログの形で隠れていた見た目のまま選ぶ先を探し、何も選ばないため、自分で選ぶ
    cancelButton.focus();
  }

  // 開いている間に文が変わったら(ほかの端末からメモが届いた等)、読み上げに伝え、進めるボタンを少しの間押せなくする。
  // 画面の名前は、開いたときに読まれるだけで、変わっても読まれないため、読み上げの囲みで伝える
  const changed = new ShownFor();
  let rereading = $state(false);
  // 文が同じなら、元になる値が変わっても動き直さないように、文だけを見る
  const current = $derived(message);
  $effect(() => {
    if (!opened || current === untrack(() => text)) return;
    text = current;
    changed.show();
    rereading = true;
    const timer = setTimeout(() => (rereading = false), REREAD_MS);
    return () => {
      clearTimeout(timer);
      rereading = false;
      changed.hide();
    };
  });

  let confirmed = false;
  function confirm() {
    if (rereading) return;
    confirmed = true;
    // 進めたことで文が変わっても(中のメモがなくなった等)、もう替えない
    opened = false;
    onconfirm();
    dialog.close();
  }

  // 知らせは、この部品が消えた後にも届くため、bind:this ではなく、知らせの元を見る
  function closed({ currentTarget }: Event & { currentTarget: HTMLDialogElement }) {
    // 開き直すために閉じた知らせ(modal-in-popover.ts)は数えない。すぐに答えると、それも答えた後に届く
    if (currentTarget.open || !asking) return;
    asking = false;
    releasePopover(currentTarget);
    opened = false;
    if (!confirmed) oncancel?.();
    confirmed = false;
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
<dialog class="modal" aria-labelledby={titleId} bind:this={dialog} onclose={closed}>
  <div class="modal-box">
    <p id={titleId} class="wrap-break-word">{text}</p>
    <LiveRegion shown={changed.shown} class="sr-only">{text}</LiveRegion>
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
        aria-disabled={rereading}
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
