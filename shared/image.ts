// 画像の決まり。サーバーと、これから作る画面の処理(縮める・送る)で同じ値を使うため、ここに1か所でまとめる

// 1枚の画像について置くもの。large は大きく見る画面で出す画像、thumb はカードのサムネイル
export const IMAGE_KINDS = ["large", "thumb"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

// 受け付ける画像の形式。ブラウザで縮めるときに WebP で作り、作れないブラウザでは JPEG で作る
export const IMAGE_TYPES = ["image/webp", "image/jpeg"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export function isImageType(type: string | undefined): type is ImageType {
  return IMAGE_TYPES.includes(type as ImageType);
}

// 1枚の大きさの上限(バイト)。縮めた後なら収まる見込みの仮の値。サーバーはこれを超える画像を 400 で受け付けない
export const MAX_IMAGE_BYTES: Readonly<Record<ImageKind, number>> = {
  large: 2 * 1024 * 1024,
  thumb: 200 * 1024,
};
