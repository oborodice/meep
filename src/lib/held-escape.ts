import { isImeKey } from "./ime";

// Esc を押し続けたときの繰り返しを、なかったことにする。1度押したら、手前の1つだけを閉じるため。
// 手前のもの(名前の入力欄・吹き出し・確かめの画面等)が最初の Esc で閉じると、繰り返しが、後ろのもの(引き出したサイドバー・設定のメニュー等)まで閉じる。
// 受ける所ごとではなくここで止めるのは、ブラウザが閉じるもの(dialog・popover)には、受ける所がないため

// 見張りを始める(App.svelte)。返したものを呼ぶと、やめる
export function ignoreHeldEscape(): () => void {
  const onkeydown = (e: KeyboardEvent) => {
    // 変換のためのキーは止めない(変換を取り消している間のため)
    if (e.key !== "Escape" || !e.repeat || isImeKey(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // どの部品よりも先に受ける(capture)
  window.addEventListener("keydown", onkeydown, true);
  return () => window.removeEventListener("keydown", onkeydown, true);
}
