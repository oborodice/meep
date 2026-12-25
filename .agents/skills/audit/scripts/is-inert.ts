declare global {
  interface Window {
    isInert: (element: Element) => boolean;
  }
}

// 操作できなくした所と、開いたダイアログの後ろか(読み上げにも渡らない)を答える isInert を、画面に足す。
// 画面の中で動く(外の値は使えない)
export function addIsInert(): void {
  window.isInert = (element) => {
    const dialogs = [...document.querySelectorAll("dialog:modal")];
    const behind = dialogs.length > 0 && !dialogs.some((dialog) => dialog.contains(element));
    return behind || element.closest("[inert]") !== null;
  };
}
