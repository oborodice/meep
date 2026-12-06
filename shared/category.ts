// カテゴリの形と決まり。画面・端末の保存・通信・サーバーのどこからでも使う
export type Category = {
  readonly id: string; // 端末で作るUUID
  readonly name: string;
  // サイドバーでの並び順(小さいほど上)。今は作った順に振る。手で並べ替える機能を足すときに、形を変えずに済むよう最初から持つ
  readonly position: number;
  readonly createdAt: number;
  readonly updatedAt: number;
};

// 名前の長さの上限(文字数)。空白だけの名前は認めない(isBlank)
export const MAX_CATEGORY_NAME_LENGTH = 50;
