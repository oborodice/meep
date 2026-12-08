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

// メモが持つ画像の1枚。URL は持たず、ID から決まった形で作る(/api/images/<id>/large・…/thumb)。
// 幅と高さ(ピクセル)は、読み終える前から表示の枠の形を決めるため。どの画像のものにするかは仮で、大きい画像のもの(縮める処理で決める)
export type MemoImage = {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly type: ImageType;
};

// 1つのメモに付けられる画像の枚数の上限。サーバーはこれを超えるメモを 400 で受け付けない
export const MAX_IMAGES = 10;

// 1枚の大きさの上限(バイト)。縮めた後なら収まる見込みの仮の値。サーバーはこれを超える画像を 400 で受け付けない
export const MAX_IMAGE_BYTES: Readonly<Record<ImageKind, number>> = {
  large: 2 * 1024 * 1024,
  thumb: 200 * 1024,
};
