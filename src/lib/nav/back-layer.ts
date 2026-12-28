// 画面の上に重ねて出すもの(大きく見る画面・狭い画面で引き出したサイドバー)を、スマホの「戻る」で閉じられるようにする。
// 開いたときに履歴に1つ印を足し(URL は変えない)、「戻る」でその印だけが戻ったら onback で知らせる。前の画面には戻らない。
// 印を足さないと、「戻る」で閉じるつもりが、前の画面に移る・アプリから出てしまうため。
// ほかの道(閉じるボタン・Esc)で閉じたとき・閉じずに消えるときは、dispose で印を戻す(onback は呼ばない)
// 印ごとに番号を付ける(dispose で、今の履歴が自分の印かを見分けるため。進むで、前に閉じた印に来ることもある)
let count = 0;

export function openBackLayer(onback: () => void): { dispose(): void } {
  const id = ++count;
  // まだ印が残っているか
  let open = true;
  const stop = () => {
    open = false;
    removeEventListener("popstate", onpopstate);
  };
  const onpopstate = () => {
    stop();
    onback();
  };
  // 一覧のどこを見ていたか(kept-place.ts)も写す(開いたまま読み込み直しても、同じ所から見られるように)
  history.pushState({ ...history.state, layer: id }, "");
  addEventListener("popstate", onpopstate);
  return {
    // 「戻る」でもう印が戻っていれば、何もしない(さらに戻ると、前の画面に移るため)。
    // 重ねたものから画面を選び、印が移った画面に置き換わっていたときも、戻さない(選んだ画面から戻ってしまうため。route.svelte.ts)
    dispose() {
      if (!open) return;
      stop();
      if (history.state?.layer === id) history.back();
    },
  };
}

// 今の履歴が、重ねたものの印か
export function isBackLayerEntry(): boolean {
  return history.state?.layer !== undefined;
}
