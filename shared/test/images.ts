// 端末の結合テストで、付けた画像を用意するための補助
import { putImage } from "../db";
import type { ImageKind } from "../image";
import { queued } from "./memos";

// 付けた画像(大きい画像とサムネイル)。中身で見分けられるよう、ID と種類を入れる
export function images(id: string): Record<ImageKind, Blob> {
  return {
    large: new Blob([`${id}-large`], { type: "image/webp" }),
    thumb: new Blob([`${id}-thumb`], { type: "image/webp" }),
  };
}

// 画像を端末に残し、送信待ちに積み終えるまで待つ
export async function saveImage(id: string): Promise<void> {
  const done = queued();
  putImage(id, images(id));
  await done;
}
