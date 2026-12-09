import { MAX_IMAGES } from "#shared/image";
import { requestPersistentStorage } from "./persist";
import { ImageTooLargeError, resizeImage, UnreadableImageError, type ResizedImage } from "./resize";

// 付ける画像(縮めたもの)と、サムネイルを出すための URL(ページの中だけで使う)
type Attachment = { readonly image: ResizedImage; readonly url: string };

// メモに付ける前の画像。選んだ画像を縮めて溜め、外す・付けられなかった理由を伝える。書く欄1つごとに1つ作る。
// サムネイルの URL は、外したとき・空にしたときに片付ける。使い終えたら(書く欄が消えるとき)、dispose を呼ぶ
export class Attachments {
  #items = $state<Attachment[]>([]);
  // 縮めている途中か(その間は、ほかの画像を選べない)
  #resizing = $state(false);
  // 付けられなかった画像の知らせ(次に選ぶか、空にするまで出す)
  #errors = $state<string[]>([]);
  // 使い終えたか。縮めている途中に使い終えたら、縮め終えた画像は足さずに捨てる(URL を作ると、片付ける人がいないため)
  #disposed = false;

  get items(): readonly Attachment[] {
    return this.#items;
  }

  get images(): ResizedImage[] {
    return this.#items.map(({ image }) => image);
  }

  get resizing(): boolean {
    return this.#resizing;
  }

  get errors(): readonly string[] {
    return this.#errors;
  }

  // 画像を選べるか(縮めている途中でなく、上限の枚数に達していない)
  get canPick(): boolean {
    return !this.#resizing && this.#items.length < MAX_IMAGES;
  }

  // 選んだ画像を、1枚ずつ縮めて足す(一度に縮めると、大きな写真でメモリが足りなくなるため)。
  // 上限の枚数を超えた分は足さず、そう伝える
  async add(files: readonly File[]): Promise<void> {
    if (files.length === 0) return;
    requestPersistentStorage();
    const room = MAX_IMAGES - this.#items.length;
    this.#errors =
      files.length > room
        ? [`画像は${MAX_IMAGES}枚までです。${files.length - room}枚は付けませんでした`]
        : [];
    this.#resizing = true;
    try {
      for (const file of files.slice(0, room)) {
        try {
          const image = await resizeImage(file);
          if (this.#disposed) return;
          this.#items.push({ image, url: URL.createObjectURL(image.thumb) });
        } catch (error) {
          this.#errors.push(errorMessage(file, error));
        }
      }
    } finally {
      this.#resizing = false;
    }
  }

  remove(i: number): void {
    URL.revokeObjectURL(this.#items[i].url);
    this.#items.splice(i, 1);
  }

  // 付けた画像と知らせを空にする(メモを追加したとき)
  clear(): void {
    for (const { url } of this.#items) URL.revokeObjectURL(url);
    this.#items = [];
    this.#errors = [];
  }

  // 使い終えた(書く欄が消えるとき)。付けた画像を片付け、縮めている途中の画像も足さない
  dispose(): void {
    this.#disposed = true;
    this.clear();
  }
}

function errorMessage(file: File, error: unknown): string {
  if (error instanceof UnreadableImageError) return `${file.name}: 読めない画像です`;
  if (error instanceof ImageTooLargeError) return `${file.name}: 大きすぎて付けられません`;
  console.error(error);
  return `${file.name}: 付けられませんでした`;
}
