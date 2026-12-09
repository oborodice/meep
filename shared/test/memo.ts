// テストで使うメモを作る。端末の保存(db.ts)を読み込まないため、ブラウザのテストからも使える
// (読み込むと、それだけで IndexedDB を開く)。メモに項目が増えたら、ここだけを直す
import type { MemoImage } from "../image";
import type { Memo } from "../memo";

// 本文を省くと ID と同じにする。書いた・直した時刻は 1、ゴミ箱には入っていない、未分類、画像なし。変えたい項目は fields で上書きする
export function memo(id: string, body = id, fields: Partial<Omit<Memo, "id" | "body">> = {}): Memo {
  return {
    id,
    body,
    createdAt: 1,
    updatedAt: 1,
    trashedAt: null,
    categoryId: null,
    images: [],
    ...fields,
  };
}

// メモに付いた画像の情報。大きさ・形式は使わないテストのための、決まった値にする
export function memoImage(id: string): MemoImage {
  return { id, width: 10, height: 10, type: "image/webp" };
}
