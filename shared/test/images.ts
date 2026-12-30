// 端末の結合テストで、付けた画像を用意するための補助
import { putImage } from "../db";
import type { ImageKind } from "../image";

// 付けた画像(大きい画像とサムネイル)。中身で見分けられるよう、ID と種類を入れる
export function images(id: string): Record<ImageKind, Blob> {
  return {
    large: new Blob([`${id}-large`], { type: "image/webp" }),
    thumb: new Blob([`${id}-thumb`], { type: "image/webp" }),
  };
}

// 中身を読むのに時間がかかる画像(本物のブラウザでは、読み終えるのは後のタスクになる)
export function slowImages(id: string): Record<ImageKind, Blob> {
  const slow = images(id);
  for (const blob of Object.values(slow)) {
    const read = blob.arrayBuffer.bind(blob);
    blob.arrayBuffer = () => new Promise((resolve) => setTimeout(() => resolve(read()), 10));
  }
  return slow;
}

// 画像を端末に残し、送信待ちに積み終えるまで待つ
export async function saveImage(id: string): Promise<void> {
  await putImage(id, images(id));
}
