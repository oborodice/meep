import type { ImageKind } from "#shared/image";

// R2 の中の画像の置き場所。画像ごとに images/{ID}/ の下に、大きい画像とサムネイルを置く。
// 画面用の API の画像(app/images.ts)・メモ(app/memos.ts。置かれていない画像を返す)と、使われていない画像の掃除(image-cleanup.ts)で使う
export const IMAGE_PREFIX = "images/";

// どのメモにも付いていない画像の記録(image-cleanup.ts)の置き場所。D1 ではなく、画像と同じ R2 に1つのファイルで置く。
// D1 を戻しても作り直しても、記録は画像と一緒に残り、行も増えない
export const ORPHAN_RECORD_KEY = "orphan-images.json";

export function imageKey(id: string, kind: ImageKind): string {
  return `${IMAGE_PREFIX}${id}/${kind}`;
}

export function imageIdOf(key: string): string {
  return key.slice(IMAGE_PREFIX.length).replace(/\/.*/, "");
}
