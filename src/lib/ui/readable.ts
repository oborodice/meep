import { dialogOpen } from "./open-dialogs";

// 読み上げの囲み(region)の中身が、今、読み上げに出るか。モーダルの dialog が開いている間と、
// 囲みを止めている間(inert。狭い画面でメニューを引き出した・サインイン画面に切り替わった等)は出ず、
// その間に変わった中身は、また出るようになっても読まれない。
// region を省くと、dialog だけを見る
export function readable(region?: Element): boolean {
  return !dialogOpen() && !region?.closest("[inert]");
}

// 読み上げに出るようになったら、run を1回呼ぶ。返す関数で、待つのをやめる。
// dialog の close の知らせは待たない。閉じてすぐ消える dialog(完全に削除したカードの確かめの画面)からは、ページに届かないため。
// 閉じずに、置いてある所ごと消えることもあるため(戻るで画面が替わった・ほかの端末でそのカテゴリが消された)、要素の出入りも見る
export function onReadable(run: () => void, region?: Element): () => void {
  const observer = new MutationObserver(() => {
    if (!readable(region)) return;
    observer.disconnect();
    run();
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributeFilter: ["open", "inert"],
  });
  return () => observer.disconnect();
}
