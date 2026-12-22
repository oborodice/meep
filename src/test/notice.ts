// ブラウザのテストで、画面の下に重ねて出す知らせ(Notices.svelte)の枠を、中の文言・ボタンから探す。
// 枠は、読み上げの囲み(LiveRegion.svelte)の中に、そのまま置いてある
export function noticeBox(inside: Element): HTMLElement {
  const box = inside.closest('[role="status"], [role="alert"]')?.firstElementChild;
  if (!(box instanceof HTMLElement)) throw new Error("Not inside a shown notice");
  return box;
}
