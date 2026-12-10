// 画像の要素(object-contain で枠いっぱいに置いたもの)のうち、実際に絵が描かれている所に、点が入るか。
// 大きく見る画面で、絵の周りの余白(要素の中だが、絵はない所)を押したら閉じるために使う。
// まだ読み終えていない(絵の大きさが分からない)ときは、絵はないものとする
export function isOnPicture(img: HTMLImageElement, x: number, y: number): boolean {
  const { naturalWidth, naturalHeight } = img;
  if (naturalWidth === 0 || naturalHeight === 0) return false;
  const box = img.getBoundingClientRect();
  // object-contain: 縦横の比を保って、枠に収まる一番大きい大きさで、真ん中に描く
  const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  const left = box.left + (box.width - width) / 2;
  const top = box.top + (box.height - height) / 2;
  return x >= left && x <= left + width && y >= top && y <= top + height;
}
