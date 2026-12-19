import type { ImageKind } from "#shared/image";

// R2 の中の画像の置き場所。画像ごとに images/{ID}/ の下に、大きい画像とサムネイルを置く。
// 画面用の API の画像(app/images.ts)・メモ(app/memos.ts。置かれていない画像を返す)と、使われていない画像の掃除(image-cleanup.ts)で使う
export const IMAGE_PREFIX = "images/";

export function imageKey(id: string, kind: ImageKind): string {
  return `${IMAGE_PREFIX}${id}/${kind}`;
}

// 置き場所から、画像の ID を取り出す
export function imageIdOf(key: string): string {
  return key.slice(IMAGE_PREFIX.length).split("/")[0];
}
