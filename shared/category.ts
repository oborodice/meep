import { isBlank, isOverLimit } from "./text";

// カテゴリの形と決まり。画面・端末の保存・通信・サーバのどこからでも使う
export type Category = {
  readonly id: string; // 端末で作るUUID
  readonly name: string;
  // サイドバーでの並び順(小さいほど上)。今は作った順に振る。手で並べ替える機能を足すときに、形を変えずに済むよう最初から持つ
  readonly position: number;
  readonly createdAt: number;
  readonly updatedAt: number;
};

// 名前の長さの上限(文字数。数え方は text.ts の isOverLimit)
export const MAX_CATEGORY_NAME_LENGTH = 50;

// 名前として認めるか。空・空白と改行だけ・長すぎる名前は認めない(画面もサーバも、この決まりで確かめる)
export function isValidCategoryName(name: string): boolean {
  return !isBlank(name) && !isOverLimit(name, MAX_CATEGORY_NAME_LENGTH);
}
