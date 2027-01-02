// 画像の決まり。サーバと、画面の処理(縮める・付ける・送る)で同じ値を使うため、ここに1か所でまとめる

// 1枚の画像について置くもの。large は大きく見る画面で出す画像、thumb はカードのサムネイル
export const IMAGE_KINDS = ["large", "thumb"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

// 受け付ける画像の形式。画面は、どのブラウザでも WebP で作る(src/lib/images/webp.ts)
export const IMAGE_TYPES = ["image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export function isImageType(type: string | undefined): type is ImageType {
  return IMAGE_TYPES.includes(type as ImageType);
}

// メモが持つ画像の1枚。URL は持たず、ID から決まった形で作る(/api/app/images/<id>/large・…/thumb)。
// 幅と高さ(ピクセル)は、読み終える前から表示の枠の形を決めるため。大きい画像のもの(src/lib/images/resize.ts で、そう作る)
export type MemoImage = {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly type: ImageType;
};

// 1つのメモに付けられる画像の枚数の上限。画面が、これを超えて付けさせない。
// いくつかの端末が別々に付けた画像が合わさると、超えることがある(どれも残すため。mergeImages)。減らすまで、足せないだけになる
export const MAX_IMAGES = 10;

// 画像の一覧(held)に、ほかで変えた画像(changedIds)だけを反映する。latest は、変えた側の今の一覧で、あれば付けた画像、なければ外した画像。
// 変えていない画像は held のまま(変えた側がまだ知らない画像を消さず、もう外された画像を戻さないように)。付けた画像は、後ろに足す。
// サーバ(worker/app/memos.ts の mergedImages)も、同じ決まりを SQL で行う
export function mergeImages(
  held: readonly MemoImage[],
  latest: readonly MemoImage[],
  changedIds: readonly string[],
): MemoImage[] {
  const ids = new Set(changedIds);
  const has = (images: readonly MemoImage[], { id }: MemoImage) =>
    images.some((image) => image.id === id);
  return [
    ...held.filter((image) => !ids.has(image.id) || has(latest, image)),
    ...latest.filter((image) => ids.has(image.id) && !has(held, image)),
  ];
}

// before から next にするのに、付けた・外した画像の ID
export function changedImageIds(
  before: readonly MemoImage[],
  next: readonly MemoImage[],
): string[] {
  const ids = (images: readonly MemoImage[]) => new Set(images.map(({ id }) => id));
  const [old, now] = [ids(before), ids(next)];
  return [...[...old].filter((id) => !now.has(id)), ...[...now].filter((id) => !old.has(id))];
}

// 1枚の大きさの上限(バイト)。縮めた後なら収まる見込みの仮の値。サーバはこれを超える画像を 400 で受け付けない
export const MAX_IMAGE_BYTES: Readonly<Record<ImageKind, number>> = {
  large: 2 * 1024 * 1024,
  thumb: 200 * 1024,
};

// 縮めるときの大きさ(ピクセル)。large は長い辺をここまでに縮める(小さい画像は大きくしない。細長い画像は LONG_IMAGE_RATIO)。
// thumb は真ん中を正方形に切り、1辺をここまでに縮める(カードでは正方形の枠に出すため)。どちらも仮の値
export const IMAGE_SIZES: Readonly<Record<ImageKind, number>> = {
  large: 1600,
  thumb: 400,
};

// 長い辺が短い辺のこの倍を超える画像(ページ全体のスクリーンショット等)は、長い辺ではなく、全体の点の数を、
// 1辺が IMAGE_SIZES.large の正方形と同じまでに縮める(長い辺で縮めると、短い辺が細くなりすぎて、文字が読めないため)。
// ふつうの写真と、たいていのスマホの1画面のスクリーンショット(21:9 で 2.33 倍)が入らない値
// (折りたたむスマホの外側の画面等、もっと細長いものは入り、長い辺で縮めるより大きく残る)
export const LONG_IMAGE_RATIO = 2.5;

// WebP の1辺の上限(ピクセル。https://developers.google.com/speed/webp/faq)
export const MAX_WEBP_SIDE = 16383;

// 縮めるときの画質(0〜100。100が最も良い)。上限の大きさを超えたら、RETRY で1回だけ作り直す。どちらも仮の値
export const IMAGE_QUALITY = 80;
export const IMAGE_RETRY_QUALITY = 60;
