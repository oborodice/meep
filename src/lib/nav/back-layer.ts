// 画面の上に重ねて出すもの(大きく見る画面)を、スマホの「戻る」で閉じられるようにする。
// 開いたときに履歴に1つ印を足し(URL は変えない)、「戻る」でその印だけが戻ったら onback で知らせる。前の画面には戻らない。
// 印を足さないと、「戻る」で閉じるつもりが、前の画面に移る・アプリから出てしまうため。
// ほかの道(閉じるボタン・Esc)で閉じたとき・閉じずに消えるときは、dispose で印を戻す(onback は呼ばない)
export function openBackLayer(onback: () => void): { dispose(): void } {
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
  history.pushState({ layer: true }, "");
  addEventListener("popstate", onpopstate);
  return {
    // 「戻る」でもう印が戻っていれば、何もしない(さらに戻ると、前の画面に移るため)
    dispose() {
      if (!open) return;
      stop();
      history.back();
    },
  };
}
