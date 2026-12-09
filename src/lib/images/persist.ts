// 画像を溜めると、端末が満杯になったときに、ブラウザがサイトの保存を丸ごと消すことがあり、まだ送っていないメモも消える。
// そうならないよう、画像を付けるときに、保存を消さないよう頼む(認めるかはブラウザが決める)。
// 頼むのは、ページを開いている間に1回だけにする(書く欄が作り直されるたびに頼まないように)
let requested = false;

export function requestPersistentStorage(): void {
  if (requested) return;
  requested = true;
  navigator.storage.persist().catch(console.error);
}
