import type { AttachedImage } from "#shared/db";
import { MAX_IMAGES } from "#shared/image";
import { setAttaching } from "../../storage/edit-locks";
import { letters } from "../../memos/card/memo-name";
import {
  ImageTooLargeError,
  resizeImage,
  UnreadableImageError,
  type ResizedImage,
} from "../resize";

// 添付する画像(縮めたもの)と、その ID(書きかけとして端末に残すとき(drafts.svelte.ts)も、メモに付いた後も同じ)・サムネイルを出すための URL(ページの中だけで使う)
type Attachment = {
  readonly id: string;
  readonly image: ResizedImage;
  readonly url: string;
  // 書きかけと一緒に端末に保存しようとして、できていないか(保存できるまで、そう伝える)
  saveFailed: boolean;
};

// 縮め終えた画像の、溜めずにすぐ付ける付け方(カード)。付け終えたら、付けられた枚数で解決する(縮めている間に、ほかで画像が付いて、上限を超えることも、端末に書けないこともあるため)
type Attach = (images: AttachedImage[]) => Promise<number>;

// 上限の枚数の知らせ。添付した枚数や、今は添付できないことには触れない(縮めている途中の画像で上限に達しているときも、
// 出している間に画像を外したときも、正しいままにするため)
const LIMIT_MESSAGE = `画像は1つのメモに${MAX_IMAGES}枚が上限です。`;
// 端末に保存できていない・できなかった知らせの、後ろの文
const CHECK_SPACE = "端末の空き容量を確認してください。";

// 添付している途中(縮めて、カードなら端末に書き終えるまで)の画像があるか(このタブの、書く欄とカードの全て)
let attachingCalls = $state(0);
export function isAttaching(): boolean {
  return attachingCalls > 0;
}
function countAttaching(change: 1 | -1): void {
  attachingCalls += change;
  setAttaching(isAttaching());
}

// メモに付ける前の画像。選んだ・貼り付けた・落とした画像を縮めて溜め、外す・付けられなかった理由と、付いたまま端末に保存できていないことを伝える。書きかけ1つごとに1つ作る。カードの分は、同じメモのカードで共有する(card-attachments.ts)。
// サムネイルの URL は、外したとき・空にしたとき・取り出したときに片付ける。出していた画面が消えたら(空の書きかけを片付けるとき・カードが消えるとき)、leaveScreen を呼ぶ
export class Attachments {
  // もうメモに付いている枚数(カードで付け足すとき)。上限の枚数は、これと合わせて数える
  #attached: () => number;
  #items = $state<Attachment[]>([]);
  // 添付している途中か(その間に来た画像は、順番を待たせる)
  #attaching = $state(false);
  // 足す順番を待っている・添付している呼び出しの数と、最後の呼び出し(次はその後に縮める)
  #pending = 0;
  #last: Promise<void> = Promise.resolve();
  // まだ縮め終えていない枚数。順番を待っている分は、上限を超える分も数える(付けられる枚数は、縮め始めるときまで決まらないため)
  #unfinished = $state(0);
  // 添付を始めてから(途中に足した分も合わせて)付けられた枚数。すぐ付けるときは、縮めた枚数ではなく、メモに付いた枚数。取り出した・外した後も、添付していないときに次に選ぶまで残す(外したことは、別に伝える。MemoForm.svelte・UndoRemoveImages.svelte)
  #added = $state(0);
  // 付けられなかった画像と、上限の枚数の知らせ(添付していないときに次に選ぶか、空にするまで出す)
  #errors = $state<string[]>([]);
  // 縮めた画像の元のファイルの名前(付けた後に、端末に保存できなかったと伝えるときに使う)。
  // 大きい画像で引く(溜めた画像は $state が包んだ別の物になり、その物では引けないため)
  #names = new WeakMap<Blob, string>();
  // 知らせを出していた画面が消えた後の、知らせの出し方
  #tellElsewhere: ((message: string) => void) | undefined;
  #memoGoneTold = false;

  constructor(attached: () => number = () => 0) {
    this.#attached = attached;
  }

  get items(): readonly Readonly<Attachment>[] {
    return this.#items;
  }

  get images(): AttachedImage[] {
    return this.#items.map(({ id, image }) => ({ ...image, id }));
  }

  get attaching(): boolean {
    return this.#attaching;
  }

  get added(): number {
    return this.#added;
  }

  // 出す知らせ。端末に保存できていない画像の分は、保存できる・外すと消え、試し直すたびに出し直さないように、画像の今の状態から作る。
  // 何枚あっても1つにまとめ(同じ文で「追加」を画面の外に押し出さないように)、何枚目かで伝える(貼り付けた画像は、どれも同じ名前のことがあるため)。
  // 添付し終えてから伝える(一度に選んだ画像は1枚ずつ保存するため、途中で伝えると、1枚増えるたびに読み上げる)
  get errors(): readonly string[] {
    const positions = this.#items.flatMap(({ saveFailed }, i) => (saveFailed ? [i + 1] : []));
    if (this.#attaching || positions.length === 0) return this.#errors;
    return [
      ...this.#errors,
      `${positions.join("・")}枚目の画像: 端末に保存できていません。${CHECK_SPACE}`,
    ];
  }

  // 書きかけと一緒に端末に保存できていない画像があるか
  get saveFailed(): boolean {
    return this.#items.some(({ saveFailed }) => saveFailed);
  }

  // その画像を、書きかけと一緒に端末に保存できなかった・できた(drafts.svelte.ts)。もう外していれば、何もしない
  setSaveFailed(id: string, failed: boolean): void {
    const item = this.#items.find((item) => item.id === id);
    if (item) item.saveFailed = failed;
  }

  // 縮め終えるのを待っている画像のうち、付けられる枚数。選んだときから、サムネイルの場所を空けておく
  // (縮め終えてから空けると、「×」を押そうとした所に「追加」が来る等、下のボタンが後から動くため)
  get waiting(): number {
    // 待っていなければ、残りの枚数を数えない(数えると、1文字打つたびに、出ている全てのカードが全部のメモを探すため)
    return this.#unfinished && Math.min(this.#unfinished, this.#room());
  }

  // 画像を選べるか(付けた枚数と、待っている枚数を合わせて、上限に達していない)
  get canPick(): boolean {
    return this.#room() > this.#unfinished;
  }

  // あと何枚付けられるか(上限を超えて付いていても、負にはしない)
  #room(): number {
    return Math.max(0, MAX_IMAGES - this.#attached() - this.#items.length);
  }

  // 選んだ・貼り付けた・落とした画像を、1枚ずつ縮めて足す(一度に縮めると、大きな写真でメモリが足りなくなるため)。
  // 添付している途中に呼ばれたら、前の呼び出しが終わってから縮める。
  // 上限の枚数を超えた分は足さず、そう伝える(残りの枚数は、縮め始めるときに数える)。
  // 知らせは、添付していないときに呼ばれたら消し、添付している途中なら後に足す。
  // attach: 溜めずに、縮め終えたらこれで付ける。付け終えてから、添付し終えたことにする(読み上げる枚数(added)が、そのときに決まっているように)
  add(files: readonly File[], attach?: Attach): Promise<void> {
    if (files.length === 0) return Promise.resolve();
    this.#unfinished += files.length;
    if (this.#pending === 0) {
      this.#errors = [];
      this.#added = 0;
    }
    this.#pending += 1;
    countAttaching(1);
    this.#attaching = true;
    this.#last = this.#last
      .then(() => this.#resize(files))
      .then((resized) => (attach && resized > 0 ? attach(this.#take()) : resized))
      .then((added) => {
        this.#added += added;
      })
      .finally(() => {
        this.#pending -= 1;
        countAttaching(-1);
        if (this.#pending === 0) this.#attaching = false;
      });
    return this.#last;
  }

  // 縮めて溜める。溜めた枚数を返す
  async #resize(files: readonly File[]): Promise<number> {
    const accepted = files.slice(0, this.#room());
    const over = files.length - accepted.length;
    let resized = 0;
    this.#unfinished -= over;
    this.leftOut(over);
    for (const file of accepted) {
      try {
        const image = await resizeImage(file);
        this.#names.set(image.large, shownFileName(file.name));
        this.#push(crypto.randomUUID(), image);
        resized += 1;
      } catch (error) {
        this.#tell(errorMessage(file, error));
      }
      this.#unfinished -= 1;
    }
    return resized;
  }

  #push(id: string, image: ResizedImage): void {
    const url = URL.createObjectURL(image.thumb);
    this.#items.push({ id, image, url, saveFailed: false });
  }

  // 端末に残しておいた書きかけの画像を戻す(元のファイルの名前は残していない)
  restore(images: readonly AttachedImage[]): void {
    for (const { id, ...image } of images) this.#push(id, image);
  }

  remove(i: number): void {
    for (const { url } of this.#items.splice(i, 1)) URL.revokeObjectURL(url);
  }

  // 溜めた画像を取り出して空にする(カードで、縮め終えた画像をメモに付けるとき)。知らせは残す
  #take(): AttachedImage[] {
    const images = this.images;
    for (const { url } of this.#items) URL.revokeObjectURL(url);
    this.#items = [];
    return images;
  }

  // 上限の枚数を超えて付けられなかった枚数(count)を伝える。超えていなければ(0以下)、何もしない。
  // 取り出した後に分かった分(縮めている間に、ほかの端末で画像が付いた等)は、メモに付けた側が呼ぶ
  leftOut(count: number): void {
    if (count <= 0) return;
    this.#tell(`${LIMIT_MESSAGE}超えた${count}枚は添付できませんでした。`);
  }

  // 上限に達していて選べないことを伝える(押せない見た目の「画像を添付」を押したとき)。上限の知らせがもう出ていれば、重ねない
  noRoom(): void {
    if (this.#errors.some((message) => message.startsWith(LIMIT_MESSAGE))) return;
    this.#tell(LIMIT_MESSAGE);
  }

  // 取り出した画像を付けるメモが、縮めている間に、ゴミ箱に入れられた(trashed)・消されたことを伝える(続けて来た画像があっても、1度だけ)
  memoGone(trashed: boolean): void {
    if (this.#memoGoneTold) return;
    this.#memoGoneTold = true;
    this.#tell(`添付が終わる前に、メモが${trashed ? "ゴミ箱に移動" : "完全に削除"}されました。`);
  }

  // 取り出した画像のうち、端末に保存できずメモに付かなかったものを伝える(memos の onUnsaved。分かるのは取り出した・空にした後)
  unsaved = (images: readonly ResizedImage[]): void => {
    for (const image of images)
      this.#tell(
        `${this.#names.get(image.large) ?? "画像"}: 端末に保存できなかったため、添付できませんでした。${CHECK_SPACE}`,
      );
  };

  // 付けた画像と知らせを空にする(メモを追加したとき)
  clear(): void {
    this.#take();
    this.#errors = [];
  }

  // 出していた画面が消えた(空の書きかけを片付けるとき・カードが消えるとき)。もう見せた知らせは忘れ、この後の知らせは tell で伝える
  // (NotAttached.svelte の tellNotAttached。ここで直に使わないのは、部品を読み込めない Node.js のテストでも、書きかけを動かすため)。
  // 縮めている途中の画像は、縮め終えて溜める(add に attach を渡していれば、それで付ける)
  leaveScreen(tell: (message: string) => void): void {
    this.#tellElsewhere = tell;
    this.#errors = [];
  }

  // 出す画面が、またできた(添付している間に戻って、同じメモの新しいカードが出た。card-attachments.ts)。この後の知らせは、また errors に出す。
  // 添付していないなら、もう見せた知らせは忘れる(前のカードより先に新しいカードができる画面の替わり方では、leaveScreen が呼ばれないため)
  enterScreen(): void {
    if (!this.#attaching) this.#errors = [];
    this.#tellElsewhere = undefined;
    this.#memoGoneTold = false;
  }

  // 出している知らせを、tell に移す(出している画面が、見る間もなく消えるとき)
  moveErrors(tell: (message: string) => void): void {
    for (const message of this.#errors) tell(message);
    this.#errors = [];
  }

  // 出している画面があるか
  get onScreen(): boolean {
    return this.#tellElsewhere === undefined;
  }

  // 今までに来た画像を添付し終えるまで待つ(add の呼び出し側の処理も済んでいる)
  settled(): Promise<void> {
    return this.#last;
  }

  // 付けられなかったこと・上限の枚数を知らせる
  #tell(message: string): void {
    if (this.#tellElsewhere) this.#tellElsewhere(message);
    else this.#errors.push(message);
  }
}

// 知らせに出すファイルの名前の長さ。画面を撮った画像等のふつうの名前は、そのまま収まる。
// 長いままだと、狭い画面で、知らせ(NotAttached.svelte)が収まらず、中を動かさないと読めない(ClosableNotice.svelte)
export const MAX_FILE_NAME = 40;
const FILE_NAME_END = 10;

// 長い名前は、間を「…」にする(終わりの番号と種類で、見分けられるように)
function shownFileName(name: string): string {
  // 見て1文字に見えるものの途中では切らない(Mac のファイルの名前は、「が」等が2つの符号に分かれている)
  const all = Array.from(letters.segment(name), ({ segment }) => segment);
  if (all.length <= MAX_FILE_NAME) return name;
  const start = all.slice(0, MAX_FILE_NAME - FILE_NAME_END - 1);
  return [...start, "…", ...all.slice(-FILE_NAME_END)].join("");
}

function errorMessage(file: File, error: unknown): string {
  const name = shownFileName(file.name);
  if (error instanceof UnreadableImageError)
    return `${name}: 対応していない形式か、壊れたファイルです。`;
  if (error instanceof ImageTooLargeError)
    return `${name}: ファイルサイズが上限を超えるため、添付できません。`;
  console.error(error);
  return `${name}: 添付できませんでした。`;
}
