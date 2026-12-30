// 開いているモーダルの dialog(確かめの画面・大きく見る画面・サインアウトの最中の画面)。開いている間、後ろにあるものは読み上げに出ない
export function openDialogs(): NodeListOf<HTMLDialogElement> {
  return document.querySelectorAll<HTMLDialogElement>("dialog[open]");
}

export function dialogOpen(): boolean {
  return openDialogs().length > 0;
}
