// 要素を選ぶ。まだ見えていない(見えるようになるのを待っている)ため選べなければ、選べるまで描画のたびに選び直す。
// 返す関数で、選び直すのをやめる(選ぶ前に閉じた等)
export function focusWhenVisible(element: HTMLElement): () => void {
  let frame = 0;
  const attempt = () => {
    element.focus();
    if (document.activeElement !== element) frame = requestAnimationFrame(attempt);
  };
  attempt();
  return () => cancelAnimationFrame(frame);
}
