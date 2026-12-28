import { waitsForUser } from "#shared/api";
import type { ImageKind } from "#shared/image";
import { loadImage } from "./load";

// 出す画像1枚(サムネイルか大きい画像)。load を呼ぶと読み(いつ読むかは呼ぶ側が決める)、読めたらページの中だけの URL(url)を作る。
// 出す1枚ごとに1つ作る(カードのサムネイル・大きく見る画面)。
// まだサーバにない(ほかの端末で付けて、まだ届いていない)・読めなかったときは、url は null のまま、failed を立てる。
// 次に load を呼んだときに読み直す。
// 読めなかったものは、時々(retryFailed)、出す側に読み直しを頼む(retries)。
// サインインが要る(401)・画面が古い(409)ときは記録しない(どちらも、同期の処理が見つけて画面に出すため)。
// 使い終えたら(出す所が消えるとき)、dispose を呼ぶ
export class LoadedImage {
  // 読めなかった画像(retryFailed で読み直しを頼む相手)
  static #failedImages = new Set<LoadedImage>();

  // 読めなかった画像それぞれに、読み直しを頼む(呼ぶのは、ウィンドウを選ぶ・送り終える等で受け取れた後と、表にある間の一定間隔。sync.ts)。
  // 読むかどうかは出す側が決める(カードのサムネイルは、画面の近くにあるものだけ読む)。
  // 一定間隔で呼ばれても、頼むのは読めなかったものだけで、1回につき1度だけ
  static retryFailed(): void {
    for (const image of LoadedImage.#failedImages) image.#retries++;
  }

  #url = $state<string | null>(null);
  // 前に読んだとき、出せなかったか(読めたら下ろす)
  #failed = $state(false);
  // 読み直しを頼まれた回数(retryFailed)
  #retries = $state(0);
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

  // 出す側は、これが変わったら load を呼ぶ
  get retries(): number {
    return this.#retries;
  }

  // もう出している・読んでいる途中なら、何もしない
  async load(): Promise<void> {
    if (this.#url !== null || this.#loading || this.#disposed) return;
    this.#loading = true;
    // 読み直している間も、読めなかった印は下ろさない。まだ読めないときに、壊れた画像の印が消えては出たり、
    // 「読み込めませんでした」を読み上げ直したりしないように
    try {
      const image = await loadImage(this.#memoId, this.#id, this.#kind);
      if (this.#disposed) return;
      if (image) this.#url = URL.createObjectURL(image);
      this.#setFailed(!image);
    } catch (error) {
      if (!waitsForUser(error)) console.error(error);
      if (!this.#disposed) this.#setFailed(true);
    } finally {
      this.#loading = false;
    }
  }

  #setFailed(failed: boolean): void {
    this.#failed = failed;
    if (failed) LoadedImage.#failedImages.add(this);
    else LoadedImage.#failedImages.delete(this);
  }

  dispose(): void {
    this.#disposed = true;
    LoadedImage.#failedImages.delete(this);
    if (this.#url !== null) URL.revokeObjectURL(this.#url);
    this.#url = null;
  }
}
