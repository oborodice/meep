// 積んだ知らせが画面の高さに収まらず、スクロールしているとき(Notices.svelte)、新しく出た知らせを見える所まで動かす。
// 知らせは、出た順ではなく決まった順に積むため、後から出たものが、見えている知らせの上や下に隠れて出ることがある。
// 囲みより高い知らせは、終わりを見せる(文の終わりに、押すボタンがあるため)。
// ふだんの同期の知らせ(オフライン等)では動かさない。利用者がすることはなく、ひとりでに出入りするため。
// その前に出た知らせ(今した操作の結果等)は、ほかの知らせの出入りで隠れないよう見せ直す。利用者がスクロールした後なら、読んでいる所から動かさない。
// 選んでいるボタン(出たときに選ぶ「元に戻す」等)のある知らせは、新しい知らせよりも先に見せる(すぐ押せるように)。そこから離れてその知らせが消えたら、新しい知らせを見せる
export function revealNewNotice(scroller: HTMLElement): () => void {
  let latest: HTMLElement | undefined;
  // 最後に動かし終えた位置
  let settled = 0;
  // 利用者がスクロールしたか。知らせが消えて、ブラウザが収まる所まで戻した分は数えない。位置には小数の差が出ることがある
  function hasUserScrolled(): boolean {
    const start = scroller.clientHeight - scroller.scrollHeight;
    return Math.abs(scroller.scrollTop - Math.max(settled, start)) > 1;
  }
  const observer = new MutationObserver((records) => {
    const noticed = records.flatMap(changedNotices).findLast((it) => !isCalmSyncNotice(it));
    if (!noticed && hasUserScrolled()) return;
    latest = noticed ?? latest;
    const shown = document.activeElement?.closest<HTMLElement>(".alert") ?? latest;
    if (shown && scroller.contains(shown)) reveal(scroller, shown);
    settled = scroller.scrollTop;
  });
  observer.observe(scroller, { childList: true, characterData: true, subtree: true });
  return () => observer.disconnect();
}

// 知らせ(NOTICE_BOX)は、読み上げの囲みの中に、出すたびに新しく入る(LiveRegion.svelte)。枠を残して文だけが替わることもある。
// 読み上げだけに伝えるもの・ボタンの吹き出し(知らせの中に出入りする)は、知らせの変わったことにしない
function changedNotices({ type, target, addedNodes }: MutationRecord): HTMLElement[] {
  if (type === "characterData") {
    const notice = target.parentElement?.closest<HTMLElement>(".alert");
    return notice ? [notice] : [];
  }
  return [...addedNodes].filter(
    (node): node is HTMLElement => node instanceof HTMLElement && node.matches(".alert"),
  );
}

// 急ぎでない同期の知らせか(SyncStatus.svelte。急ぎのものは、alert の囲みに入る)
function isCalmSyncNotice(notice: HTMLElement): boolean {
  return (
    notice.matches('[role="status"] > *') && notice.querySelector("[data-notice-text]") !== null
  );
}

// 出るときの動き(少し縮めた大きさから広げる)に左右されないよう、描いた位置ではなく、元の位置で測る。
// 知らせの下には、積んだ囲みの下の空きと同じだけ空ける。
// scrollIntoView は使わない。2本指で拡大して読んでいるとき、囲みの中だけでなく、見ている所まで知らせの方へ動かすため
function reveal(scroller: HTMLElement, notice: HTMLElement): void {
  let top = -scroller.scrollTop;
  for (let at: Element | null = notice; at instanceof HTMLElement && at !== scroller;) {
    top += at.offsetTop;
    at = at.offsetParent;
  }
  const gap = parseFloat(getComputedStyle(scroller.firstElementChild!).marginBottom);
  const roomBelow = scroller.clientHeight - gap - (top + notice.offsetHeight);
  scroller.scrollTop -= Math.min(Math.max(0, -top), roomBelow);
}
