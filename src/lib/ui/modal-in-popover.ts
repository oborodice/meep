// popover(設定のメニュー)の中に置いた dialog を、モーダルで開く。
// Chrome 124 まで・Safari 17 は、モーダルを開くと、開いている popover を、その dialog を中に持つものまで閉じる。
// 閉じた popover の中の dialog は見えず、見えないまま後ろを操作できなくする(サインアウトの確かめに答えられなかった)。
// 閉じられたら、ブラウザが勝手に閉じない manual にして開き直し、dialog がその手前に来るよう、dialog も開き直す。
// 閉じるときの知らせ(close)は後から届くため、受ける側は、開いていれば聞き流す。
// dialog が閉じたら、releasePopover で戻す
export function showModalInPopover(dialog: HTMLDialogElement): void {
  dialog.showModal();
  const popover = dialog.closest<HTMLElement>("[popover]");
  if (!popover || popover.matches(":popover-open")) return;
  popover.popover = "manual";
  popover.showPopover();
  dialog.close();
  // 閉じると、選択が前の所に戻る。それが外なら(メモを書いていた等)、設定のメニューは自分で閉じる(SettingsMenu.svelte)
  if (!popover.matches(":popover-open")) popover.showPopover();
  dialog.showModal();
}

// manual にしていた popover を、外を押す・Esc で閉じるもの(auto)に戻す。中のほかの dialog がもう開いていれば、それが閉じるまで待つ
export function releasePopover(dialog: HTMLDialogElement): void {
  const popover = dialog.closest<HTMLElement>('[popover="manual"]');
  if (!popover || popover.querySelector("dialog[open]")) return;
  const wasOpen = popover.matches(":popover-open");
  const focused = document.activeElement;
  // 種類を変えると、ブラウザが閉じ、中の選択も外れる
  popover.popover = "auto";
  if (!wasOpen) return;
  // ブラウザは、開いたときに選んでいた所を覚え、popover を閉じたらそこを選ぶ。開くボタン(歯車)に戻るようにする。
  // 上に貼り付く列にあるため、選ぶときにページを動かさない
  document
    .querySelector<HTMLElement>(`[popovertarget="${popover.id}"]`)
    ?.focus({ preventScroll: true });
  popover.showPopover();
  if (focused instanceof HTMLElement) focused.focus();
}
