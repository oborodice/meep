// 添付する画像を、送る前にブラウザで縮める。大きい画像とサムネイルの2つを、どちらも WebP で作る(大きさ・画質は shared/image.ts)。
// 描き直すため、撮影場所等のメタデータ(EXIF)は作った画像に残らない。写真の向き(EXIF の回転)は、描く前に反映する。
// 透明な部分は、WebP がそのまま持つ(塗りつぶさない)。
// 元が GIF でも作り直すため、動く GIF は最初の1コマの止まった画像になる(動きを残すことは、今はしない)
import {
  IMAGE_QUALITY,
  IMAGE_RETRY_QUALITY,
  IMAGE_SIZES,
  LONG_IMAGE_RATIO,
  MAX_IMAGE_BYTES,
  MAX_WEBP_SIDE,
  type ImageKind,
  type ImageType,
} from "#shared/image";
import { encodeWebp } from "./webp";

// ブラウザが読めない画像(PC の Chrome での iPhone の写真の形式 HEIC 等)・画像でないファイル
export class UnreadableImageError extends Error {
  constructor() {
    super("The image could not be read");
    this.name = "UnreadableImageError";
  }
}

// 画質を下げて作り直しても、大きさの上限(MAX_IMAGE_BYTES)を超えた
export class ImageTooLargeError extends Error {
  constructor(kind: ImageKind) {
    super(`The ${kind} image is still too large after resizing`);
    this.name = "ImageTooLargeError";
  }
}

// width・height は大きい画像のもの(メモに持たせる幅と高さ)
export type ResizedImage = {
  readonly large: Blob;
  readonly thumb: Blob;
  readonly width: number;
  readonly height: number;
  readonly type: ImageType;
};

export async function resizeImage(file: Blob): Promise<ResizedImage> {
  const bitmap = await readImage(file);
  try {
    const scale = largeScale(bitmap.width, bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const large = draw(
      bitmap,
      { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
      width,
      height,
    );

    // 真ん中の正方形
    const side = Math.min(bitmap.width, bitmap.height);
    const thumbSide = Math.min(IMAGE_SIZES.thumb, side);
    const square = {
      x: (bitmap.width - side) / 2,
      y: (bitmap.height - side) / 2,
      width: side,
      height: side,
    };
    const thumb = draw(bitmap, square, thumbSide, thumbSide);

    return {
      large: await encode(large, "large"),
      thumb: await encode(thumb, "thumb"),
      width,
      height,
      type: "image/webp",
    };
  } finally {
    bitmap.close();
  }
}

// 大きい画像を、元の何倍にするか(決まりは shared/image.ts)
function largeScale(width: number, height: number): number {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if (long <= short * LONG_IMAGE_RATIO) return Math.min(1, IMAGE_SIZES.large / long);
  return Math.min(1, IMAGE_SIZES.large / Math.sqrt(width * height), MAX_WEBP_SIDE / long);
}

// 向き(EXIF の回転)を反映して読む。読めなければ UnreadableImageError
async function readImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UnreadableImageError();
  }
}

type Rect = { x: number; y: number; width: number; height: number };

// 画像の source の部分を、width × height に縮めて描き、その点を返す
function draw(bitmap: ImageBitmap, source: Rect, width: number, height: number): ImageData {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is not available");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, source.x, source.y, source.width, source.height, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

// 上限の大きさに収まるまで、画質を下げて1回だけ作り直す。収まらなければ ImageTooLargeError
async function encode(image: ImageData, kind: ImageKind): Promise<Blob> {
  for (const quality of [IMAGE_QUALITY, IMAGE_RETRY_QUALITY]) {
    const blob = await encodeWebp(image, quality);
    if (blob.size <= MAX_IMAGE_BYTES[kind]) return blob;
  }
  throw new ImageTooLargeError(kind);
}
