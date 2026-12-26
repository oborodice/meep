import { isImeKey } from "./ime";

// Enter を押し続けたときの繰り返しを、押し始めた欄で改行を続けるときだけ通し、ほかでは、なかったことにする。
// 押し始めた後に選ぶ所が移ると(「追加」の後の書く欄・削除した後の「元に戻す」・画像を外した後の隣の「×」等)、
// 繰り返しが、そこで改行したり、ボタンを押したりするため。同じボタンに残るときも、押したのは1度だけのため、1度だけにする

// 見張りを始める(App.svelte)。返したものを呼ぶと、やめる
export function ignoreHeldEnter(): () => void {
  // 改行を続けてよい欄(複数行の入力欄で、改行のために押し始めたとき)。ほかの所で押し始めたら、なし
  let writingIn: EventTarget | null = null;

  const onkeydown = (e: KeyboardEvent) => {
    // 変換のためのキーは止めない。変換を終える Enter は改行ではないため、押し続けても、その後に改行を続けない
    if (isImeKey(e)) {
      writingIn = null;
      return;
    }
    // ほかのキーは見ない(押し続けている間に Shift 等に触れても、押し始めた所を忘れないように)
    if (e.key !== "Enter") return;
    // Ctrl+Enter・Cmd+Enter は、改行ではなく追加
    const writes = e.target instanceof HTMLTextAreaElement && !e.ctrlKey && !e.metaKey;
    if (!e.repeat) {
      writingIn = writes ? e.target : null;
      return;
    }
    if (writes && e.target === writingIn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // ほかの窓等で押し始めたまま戻ってきたときの繰り返しを、前に改行した欄に入れないように、離れたら忘れる
  const onblur = () => (writingIn = null);

  // どの部品よりも先に受ける(capture)。blur は、窓から離れたときだけを受ける(capture にすると、中の欄から離れたときも届く)
  window.addEventListener("keydown", onkeydown, true);
  window.addEventListener("blur", onblur);
  return () => {
    window.removeEventListener("keydown", onkeydown, true);
    window.removeEventListener("blur", onblur);
  };
}
