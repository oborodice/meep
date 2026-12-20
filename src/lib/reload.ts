// 画面を読み込み直す。ブラウザのテストでは location.reload を差し替えられない(テストの画面ごと読み込み直す)ため、
// このファイルごと置き換えられるように分けておく
export function reloadPage(): void {
  location.reload();
}
