// 開いているモーダルの dialog(確かめの画面・大きく見る画面)。開いている間、後ろにあるものは読み上げに出ない
export function openDialogs(): NodeListOf<HTMLDialogElement> {
  return document.querySelectorAll<HTMLDialogElement>("dialog[open]");
}

export function dialogOpen(): boolean {
  return openDialogs().length > 0;
}

// 開いている dialog が全てなくなったら、run を1回呼ぶ。返す関数で、待つのをやめる。
// close の知らせは待たない。閉じてすぐ消える dialog(完全に削除したカードの確かめの画面)からは、ページに届かないため。
// 閉じずに、置いてある所ごと消えることもあるため(戻るで画面が替わった・ほかの端末でそのカテゴリが消された)、要素の出入りも見る
export function onDialogsClosed(run: () => void): () => void {
  const observer = new MutationObserver(() => {
    if (dialogOpen()) return;
    observer.disconnect();
    run();
  });
  observer.observe(document, { subtree: true, childList: true, attributeFilter: ["open"] });
  return () => observer.disconnect();
}
