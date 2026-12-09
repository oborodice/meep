// 画像を縮めた結果(src/lib/images/resize.ts の ResizedImage)の代わり。中身で見分けられるよう、名前と種類を入れる
import type { ResizedImage } from "../lib/images/resize";

export function resized(name: string, width = 10, height = 10): ResizedImage {
  return {
    large: new Blob([`${name}-large`], { type: "image/webp" }),
    thumb: new Blob([`${name}-thumb`], { type: "image/webp" }),
    width,
    height,
    type: "image/webp",
  };
}
