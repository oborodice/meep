import { onTextStyleChange } from "./text-style";

// textarea の高さを中身に合わせる。
// アプリは box-sizing: border-box で、高さに上下の枠も含まれる。scrollHeight(中身と余白)だけにすると、枠の分だけ中身が隠れるため、枠の分を足す
export function fitHeight(textarea: HTMLTextAreaElement): void {
  textarea.style.height = "auto";
  const border = textarea.offsetHeight - textarea.clientHeight;
  textarea.style.height = `${textarea.scrollHeight + border}px`;
}

// 入力のたびと、文字の間・行の高さが変わったとき(はみ出した分を隠すため、合わせ直さないと中身が隠れる)に、
// 高さを合わせる({@attach autosize} で使う)。
// プログラムから値を変えたときは input が起きないため、呼び出し側で fitHeight を呼ぶ
export function autosize(textarea: HTMLTextAreaElement) {
  // 手で大きさを変えるつまみを消し、高さを合わせ直す一瞬にスクロールバーが出て幅が揺れるのを防ぐ
  textarea.style.resize = "none";
  textarea.style.overflow = "hidden";
  const onInput = () => fitHeight(textarea);
  fitHeight(textarea);
  textarea.addEventListener("input", onInput);
  const stopWatching = onTextStyleChange(onInput);
  return () => {
    textarea.removeEventListener("input", onInput);
    stopWatching();
  };
}
