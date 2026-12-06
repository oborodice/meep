// textarea の高さを中身に合わせる
export function resize(textarea: HTMLTextAreaElement): void {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

// 入力のたびに高さを合わせる({@attach autosize} で使う)。
// プログラムから値を変えたときは input が起きないため、呼び出し側で resize を呼ぶ
export function autosize(textarea: HTMLTextAreaElement) {
  // 手で大きさを変えるつまみを消し、高さを合わせ直す一瞬にスクロールバーが出て幅が揺れるのを防ぐ
  textarea.style.resize = "none";
  textarea.style.overflow = "hidden";
  const onInput = () => resize(textarea);
  resize(textarea);
  textarea.addEventListener("input", onInput);
  return () => textarea.removeEventListener("input", onInput);
}
