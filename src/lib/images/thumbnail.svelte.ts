import { UnauthorizedError } from "#shared/api";
import { loadImage } from "./load";

// カードに出すサムネイル1枚。load を呼ぶと読み(画面に近づいたときに、呼ぶ側が呼ぶ)、読めたらページの中だけの URL(url)を作る。カードの1枚ごとに1つ作る。
// まだサーバーにない(ほかの端末で付けて、まだ届いていない)・読めなかったときは、url は null のまま(空の枠を出す)。
// 次に画面に近づいたとき(load をまた呼んだとき)に読み直す。
// ログインが要る(401)ときは何もしない(ログインが切れたことは、同期の処理が見つけてログイン画面にするため)。
// 使い終えたら(カードが消えるとき)、dispose を呼ぶ
export class Thumbnail {
  #url = $state<string | null>(null);
  #id: string;
  #loading = false;
  // 使い終えたか。読んでいる途中に使い終えたら、読めても URL を作らない(片付ける人がいないため)
  #disposed = false;

  constructor(id: string) {
    this.#id = id;
  }

  get url(): string | null {
    return this.#url;
  }

  // 画面に近づいたときに呼ぶ。もう出している・読んでいる途中なら、何もしない
  async load(): Promise<void> {
    if (this.#url !== null || this.#loading || this.#disposed) return;
    this.#loading = true;
    try {
      const image = await loadImage(this.#id, "thumb");
      if (image && !this.#disposed) this.#url = URL.createObjectURL(image);
    } catch (error) {
      if (!(error instanceof UnauthorizedError)) console.error(error);
    } finally {
      this.#loading = false;
    }
  }

  dispose(): void {
    this.#disposed = true;
    if (this.#url !== null) URL.revokeObjectURL(this.#url);
    this.#url = null;
  }
}
