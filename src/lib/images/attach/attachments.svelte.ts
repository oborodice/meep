import type { DraftImage } from "#shared/db";
import { MAX_IMAGES } from "#shared/image";
import {
  ImageTooLargeError,
  resizeImage,
  UnreadableImageError,
  type ResizedImage,
} from "../resize";

// 添付する画像(縮めたもの)と、端末に書きかけとして残すときの ID(drafts.svelte.ts)・サムネイルを出すための URL(ページの中だけで使う)
type Attachment = { readonly id: string; readonly image: ResizedImage; readonly url: string };

// 縮めている途中の画像があるか(このタブの、書く欄とカードの全て)
let resizingCalls = $state(0);
export function isResizing(): boolean {
  return resizingCalls > 0;
}

// メモに付ける前の画像。選んだ・貼り付けた・落とした画像を縮めて溜め、外す・付けられなかった理由を伝える。書きかけ・カード1つごとに1つ作る。
// サムネイルの URL は、外したとき・空にしたとき・取り出したときに片付ける。使い終えたら(空の書きかけを片付けるとき・カードが消えるとき)、dispose を呼ぶ
export class Attachments {
  // もうメモに付いている枚数(カードで付け足すとき)。上限の枚数は、これと合わせて数える
  #attached: () => number;
  #items = $state<Attachment[]>([]);
  // 縮めている途中か(その間は、「画像を添付」で選べない。貼り付け等で来た画像は、順番を待たせる)
  #resizing = $state(false);
  // 足す順番を待っている・縮めている呼び出しの数と、最後の呼び出し(次はその後に縮める)
  #pending = 0;
  #last: Promise<void> = Promise.resolve();
  // 縮め始めてから(途中に足した分も合わせて)付けられた枚数。取り出した・外した後も、次に縮め始めるまで残す(外したことは、別に読み上げる。ImageRemoveButton.svelte)
  #added = $state(0);
  // 付けられなかった画像の知らせ(縮めていないときに次に選ぶか、空にするまで出す)
  #errors = $state<string[]>([]);
  // 縮めた画像の元のファイルの名前(付けた後に、端末に保存できなかったと伝えるときに使う)。
  // 大きい画像で引く(溜めた画像は $state が包んだ別の物になり、その物では引けないため)
  #names = new WeakMap<Blob, string>();
  // 使い終えたか。縮めている途中に使い終えたら、縮め終えた画像は足さずに捨てる(URL を作ると、片付ける人がいないため)
  #disposed = false;

  constructor(attached: () => number = () => 0) {
    this.#attached = attached;
  }

  get items(): readonly Attachment[] {
    return this.#items;
  }

  get images(): ResizedImage[] {
    return this.#items.map(({ image }) => image);
  }

  get resizing(): boolean {
    return this.#resizing;
  }

  get added(): number {
    return this.#added;
  }

  get errors(): readonly string[] {
    return this.#errors;
  }

  // 画像を選べるか(縮めている途中でなく、上限の枚数に達していない)
  get canPick(): boolean {
    return !this.#resizing && this.#room() > 0;
  }

  // あと何枚付けられるか(上限を超えて付いていても、負にはしない)
  #room(): number {
    return Math.max(0, MAX_IMAGES - this.#attached() - this.#items.length);
  }

  // 選んだ・貼り付けた・落とした画像を、1枚ずつ縮めて足す(一度に縮めると、大きな写真でメモリが足りなくなるため)。
  // 縮めている途中に呼ばれたら(貼り付け・落とす)、前の呼び出しが終わってから縮める。
  // 上限の枚数を超えた分は足さず、そう伝える(残りの枚数は、縮め始めるときに数える)。
  // 知らせは、縮めていないときに呼ばれたら消し、縮めている途中なら後に足す
  add(files: readonly File[]): Promise<void> {
    if (files.length === 0) return Promise.resolve();
    if (this.#pending === 0) {
      this.#errors = [];
      this.#added = 0;
    }
    this.#pending += 1;
    resizingCalls += 1;
    this.#resizing = true;
    this.#last = this.#last
      .then(() => this.#resize(files))
      .finally(() => {
        this.#pending -= 1;
        resizingCalls -= 1;
        if (this.#pending === 0) this.#resizing = false;
      });
    return this.#last;
  }

  async #resize(files: readonly File[]): Promise<void> {
    if (this.#disposed) return;
    const room = this.#room();
    this.leftOut(files.length - room);
    for (const file of files.slice(0, room)) {
      try {
        const image = await resizeImage(file);
        if (this.#disposed) return;
        this.#names.set(image.large, file.name);
        this.#push(crypto.randomUUID(), image);
        this.#added += 1;
      } catch (error) {
        this.#errors.push(errorMessage(file, error));
      }
    }
  }

  #push(id: string, image: ResizedImage): void {
    this.#items.push({ id, image, url: URL.createObjectURL(image.thumb) });
  }

  // 端末に残しておいた書きかけの画像を戻す(元のファイルの名前は残していない)
  restore(images: readonly DraftImage[]): void {
    for (const { id, ...image } of images) this.#push(id, image);
  }

  remove(i: number): void {
    URL.revokeObjectURL(this.#items[i].url);
    this.#items.splice(i, 1);
  }

  // 溜めた画像を取り出して空にする(カードで、縮め終えた画像をメモに付けるとき)。知らせは残す
  take(): ResizedImage[] {
    const images = this.images;
    for (const { url } of this.#items) URL.revokeObjectURL(url);
    this.#items = [];
    return images;
  }

  // 上限の枚数を超えて付けられなかった枚数(count)を伝える。超えていなければ(0以下)、何もしない。
  // 取り出した後に分かった分(縮めている間に、ほかの端末で画像が付いた等)は、メモに付けた側が呼ぶ
  leftOut(count: number): void {
    if (count <= 0) return;
    this.#errors.push(
      `画像は1つのメモに${MAX_IMAGES}枚が上限です。超えた${count}枚は添付できませんでした。`,
    );
  }

  // 取り出した画像のうち、端末に保存できずメモに付かなかったものを伝える(memos の onUnsaved。分かるのは取り出した・空にした後)
  unsaved = (images: readonly ResizedImage[]): void => {
    if (this.#disposed) return;
    for (const image of images)
      this.#errors.push(
        `${this.#names.get(image.large) ?? "画像"}: 端末に保存できなかったため、添付できませんでした。端末の空き容量を確認してください。`,
      );
  };

  // 付けた画像と知らせを空にする(メモを追加したとき)
  clear(): void {
    this.take();
    this.#errors = [];
  }

  // 使い終えた(空の書きかけを片付けるとき・カードが消えるとき)。付けた画像を片付け、縮めている途中の画像も足さない
  dispose(): void {
    this.#disposed = true;
    this.clear();
  }
}

function errorMessage(file: File, error: unknown): string {
  if (error instanceof UnreadableImageError)
    return `${file.name}: 対応していない形式か、壊れたファイルです。`;
  if (error instanceof ImageTooLargeError)
    return `${file.name}: ファイルサイズが上限を超えるため、添付できません。`;
  console.error(error);
  return `${file.name}: 添付できませんでした。`;
}
