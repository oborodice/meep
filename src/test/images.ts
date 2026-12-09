// 画面のテストで使う画像の代わり
import type { ResizedImage } from "../lib/images/resize";

// 画像を縮めた結果(src/lib/images/resize.ts の ResizedImage)の代わり。中身で見分けられるよう、名前と種類を入れる
export function resized(name: string, width = 10, height = 10): ResizedImage {
  return {
    large: new Blob([`${name}-large`], { type: "image/webp" }),
    thumb: new Blob([`${name}-thumb`], { type: "image/webp" }),
    width,
    height,
    type: "image/webp",
  };
}

// 1×1 の WebP。img に出すとき、読めない中身だと壊れた画像の表示になるため、本物の画像にする。呼ぶたびに別の Blob を返す
const WEBP = Uint8Array.from(atob("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="), (c) =>
  c.charCodeAt(0),
);
export function webp(): Blob {
  return new Blob([WEBP], { type: "image/webp" });
}
