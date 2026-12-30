// 画面のテストで使う画像の代わり
import type { AttachedImage } from "#shared/db";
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

// 付ける画像。ID で見分けられるよう、名前を ID と同じにする
export function attached(id: string, width?: number, height?: number): AttachedImage {
  return { id, ...resized(id, width, height) };
}

// 選ぶ・貼る・落とすファイルの代わり(中身は空。中身を読まないテストで使う)。type は、画像でないファイルも作れる
export function imageFile(name: string, type = "image/png"): File {
  return new File([""], name, { type });
}

// 選ぶ・貼る画像(色を塗った本物の PNG)。OffscreenCanvas で描くため、本物のブラウザのテストだけで使う
export async function png(name: string, width = 40, height = 30): Promise<File> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "red";
  context.fillRect(0, 0, width, height);
  return new File([await canvas.convertToBlob({ type: "image/png" })], name, { type: "image/png" });
}

// 縮める処理の差し替え(vi.mocked(resizeImage).mockImplementation に渡す)。ファイルの名前の、縮めた画像をすぐ返す
export async function resizeByName(file: Blob): Promise<ResizedImage> {
  return resized((file as File).name);
}

// resized で作った画像の名前(中身の頭)
export async function nameOf({ large }: { large: Blob }): Promise<string> {
  return (await large.text()).replace(/-large$/, "");
}

// 1×1 の WebP。img に出すとき、読めない中身だと壊れた画像の表示になるため、本物の画像にする。呼ぶたびに別の Blob を返す
const WEBP = Uint8Array.from(atob("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="), (c) =>
  c.charCodeAt(0),
);
export function webp(): Blob {
  return new Blob([WEBP], { type: "image/webp" });
}
