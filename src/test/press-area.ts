// ボタンの押せる所を測る。見た目より広い(透明な広がりを付けた)ことも、ほかの物が上に重なって狭いこともあるため、
// 見た目の大きさ(getBoundingClientRect)ではなく、真ん中から上下左右へ 1px ずつ、そこを押すとボタンが受けるかを見ていく。
// 画面の外は押せないため、測るボタンは、周りも画面の中に入る所に置く
export function pressArea(button: Element): DOMRect {
  const box = button.getBoundingClientRect();
  // Chromium の elementFromPoint は位置を整数に丸めるため、整数の位置だけを見る
  const x = Math.round(box.left + box.width / 2);
  const y = Math.round(box.top + box.height / 2);
  const pressed = (dx: number, dy: number) =>
    button.contains(document.elementFromPoint(x + dx, y + dy));
  let [left, right, up, down] = [0, 0, 0, 0];
  while (pressed(-left - 1, 0)) left++;
  while (pressed(right, 0)) right++;
  while (pressed(0, -up - 1)) up++;
  while (pressed(0, down)) down++;
  return new DOMRect(x - left, y - up, left + right, up + down);
}
