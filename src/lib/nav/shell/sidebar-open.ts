// 広い画面(PC)で、サイドバーを開いておくか。閉じて使う人が、開くたびに閉じ直さずに済むように、端末に覚える。
// 狭い画面(スマホ)では使わない(いつも閉じた状態で始め、引き出して使う)
export const SIDEBAR_KEY = "meep:sidebar-closed";

// 既定は開いておく。閉じたときだけ覚える
export function readSidebarOpen(): boolean {
  return localStorage.getItem(SIDEBAR_KEY) === null;
}

export function saveSidebarOpen(open: boolean): void {
  if (open) localStorage.removeItem(SIDEBAR_KEY);
  else localStorage.setItem(SIDEBAR_KEY, "1");
}
