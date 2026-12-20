import { waitsForUser } from "#shared/api";
import type { ImageKind } from "#shared/image";
import { loadImage } from "./load";

// 出す画像1枚(サムネイルか大きい画像)。load を呼ぶと読み(いつ読むかは呼ぶ側が決める)、読めたらページの中だけの URL(url)を作る。
// 出す1枚ごとに1つ作る(カードのサムネイル・大きく見る画面)。
// まだサーバにない(ほかの端末で付けて、まだ届いていない)・読めなかったときは、url は null のまま、failed を立てる。
// 次に load を呼んだときに読み直す。
// サインインが要る(401)・画面が古い(409)ときは記録しない(どちらも、同期の処理が見つけて画面に出すため)。
// 使い終えたら(出す所が消えるとき)、dispose を呼ぶ
export class LoadedImage {
  #url = $state<string | null>(null);
  // 前に読んだとき、出せなかったか(読み直し始めたら下ろす)
  #failed = $state(false);
  #memoId: string;
  #id: string;
  #kind: ImageKind;
  #loading = false;
  // 使い終えたか。読んでいる途中に使い終えたら、読めても URL を作らない(片付ける人がいないため)
  #disposed = false;

  constructor(memoId: string, id: string, kind: ImageKind) {
    this.#memoId = memoId;
    this.#id = id;
    this.#kind = kind;
  }

  get url(): string | null {
    return this.#url;
  }

  get failed(): boolean {
    return this.#failed;
  }

  // もう出している・読んでいる途中なら、何もしない
  async load(): Promise<void> {
    if (this.#url !== null || this.#loading || this.#disposed) return;
    this.#loading = true;
    this.#failed = false;
    try {
      const image = await loadImage(this.#memoId, this.#id, this.#kind);
      if (this.#disposed) return;
      if (image) this.#url = URL.createObjectURL(image);
      else this.#failed = true;
    } catch (error) {
      if (!waitsForUser(error)) console.error(error);
      this.#failed = true;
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
