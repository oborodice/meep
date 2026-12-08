// 画像の決まり。サーバーと、これから作る画面の処理(縮める・送る)で同じ値を使うため、ここに1か所でまとめる

// 1枚の画像について置くもの。large は大きく見る画面で出す画像、thumb はカードのサムネイル
export const IMAGE_KINDS = ["large", "thumb"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

// 受け付ける画像の形式。画面は、どのブラウザでも WebP で作る(src/lib/images/webp.ts)。
// 元が GIF でも作り直すため、動く GIF は最初の1コマの止まった画像になる(動きを残すことは、今はしない)
export const IMAGE_TYPES = ["image/webp"] as const;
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

// 縮めるときの大きさ(ピクセル)。large は長い辺をここまでに縮める(小さい画像は大きくしない)。
// thumb は真ん中を正方形に切り、1辺をここまでに縮める(カードでは正方形の枠に出すため)。どちらも仮の値
export const IMAGE_SIZES: Readonly<Record<ImageKind, number>> = {
  large: 1600,
  thumb: 400,
};

// 縮めるときの画質(0〜100。100が最も良い)。上限の大きさを超えたら、RETRY で1回だけ作り直す。どちらも仮の値
export const IMAGE_QUALITY = 80;
export const IMAGE_RETRY_QUALITY = 60;
