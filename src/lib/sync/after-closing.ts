// 画面が裏に回った・閉じた後に、送り残しを Service Worker に送ってもらう
import { SEND_LEFT, SYNC_TAG } from "#shared/send";

// 閉じるときに、保存し終えずに残した文字と送信待ちを、すぐ送るよう頼む(sw/send-left.ts)。画面がなくなった後に届く。
// Background Sync のないブラウザでも使える。Service Worker が受け持っていない画面では何もしない(次に開いたときに送る)
function askToSendLeft(): void {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.controller?.postMessage(SEND_LEFT);
}

// 画面を閉じる・読み込み直すときに頼む。maySend が false なら頼まない。
// pagehide の中では、空にしたカードの削除(card-focus.svelte.ts)がまだ始まっていないことがある。先に頼むと、
// 削除が送られずに残るか、空の本文だけが送られるため、続いて画面が裏に回る知らせまで待つ(もう裏なら、すぐ頼む)
export function sendLeftOnClosing(maySend: () => boolean): void {
  let leaving = false;
  const ask = () => {
    if (leaving && document.visibilityState === "hidden" && maySend()) askToSendLeft();
  };
  addEventListener("pagehide", () => {
    leaving = true;
    ask();
  });
  document.addEventListener("visibilitychange", () => {
    // 戻る操作で、画面がそのまま戻ってきた
    if (document.visibilityState === "visible") leaving = false;
    ask();
  });
}

// ブラウザに「つながったら送信待ちを送って」と頼む(Background Sync)。
// ブラウザは、画面を閉じた後でも、つながったときに Service Worker を起こして送らせる(sw/sw.ts)。
// 閉じるときに頼んでも届かない(2026-12-30 に Chrome 159 で、3回とも送られなかった)ため、裏に回ったとき・オフラインになったとき・送れなかったときに、先に頼む。
// 送信待ちが空なら Service Worker は何もしないため、中身を確かめずに頼む。
// 対応していないブラウザ(iPhone・Firefox)と、Service Worker のない開発サーバでは何もしない(次に開いたときに送る)。
// 許可されていないブラウザ(Brave は既定で拒否)も、対応していないのと同じ扱いにし、エラーを出さない
export function requestBackgroundSync(): void {
  if (!("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.ready
    .then((registration) => registration.sync?.register(SYNC_TAG))
    .catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "NotAllowedError"))
        console.error(error);
    });
}
