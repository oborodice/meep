import type { DBSchema, IDBPObjectStore, StoreNames } from "idb";
import type { MemoField } from "../api";
import type { Category } from "../category";
import type { ImageKind, MemoImage } from "../image";
import type { Memo } from "../memo";

// サーバと同期するもの(ストアの名前と、入れる形)。どれも ID で見分け、同じ仕組みで送り・受け取る
export type Synced = { memos: Memo; categories: Category };
export type SyncedStore = keyof Synced;

// 端末に残す画像。大きい画像とサムネイルを、別々に1つずつ持つ(ほかの端末で付けた画像は、出したものだけを持つため)。
// 自分で付けた画像も、サーバから読んだ画像も、ここに残す。画像を出すときは、いつもここを通す。
// 中身は Blob でなく、バイト列(bytes)と形式(type)で持つ。Safari のプライベートブラウズでは、Blob を保存できないため。
export type StoredImage = { id: string; kind: ImageKind; bytes: ArrayBuffer; type: string };

export async function toStoredImage(id: string, kind: ImageKind, blob: Blob): Promise<StoredImage> {
  return { id, kind, bytes: await blob.arrayBuffer(), type: blob.type };
}

export function fromStoredImage(stored: StoredImage): Blob {
  return new Blob([stored.bytes], { type: stored.type });
}

// 送信待ちに積むもの。メモ・カテゴリに、付けた画像を足したもの
export type OutboxStore = SyncedStore | "images";

// 送りかけたメモの変更。サーバに届いたかは、応答を受け取るまで分からない。届いていれば、同じ token の送り直しは
// サーバが書かないため(ChangeToken。api.ts)、その後に手元で変えた分とは分けて、同じ token で送り直す
// (まとめて新しい token で送ると、手元で変えていない項目まで、ほかの端末の変更を戻してしまう)。
// changed は、送った項目のうち、その後に手元で変えていないもの(変えた項目は、後の変更として送るため、ここからは外す)
export type MemoAttempt = { token: string; changed: MemoField[] };

// メモの、送り終えていない変更。changed には、送りかけた項目も入れる
// (attempt を知らない古いタブが積み直して attempt を落としても、送りかけた項目が、送る項目から抜けないように)
export type MemoChange = { changed: MemoField[]; attempt?: MemoAttempt };

// 送信待ちで、何をするか。store は、メモかカテゴリか画像か(ID は UUID なので、互いに重ならない)。
// - patch(メモ): 変えた項目(changed)を、今の内容にする。changed は、送り終えるまでに変えた項目の名前(積み直すたびに足し合わせる)。
//   サーバは、この項目だけを書き換える(PATCH)。attempt は、送りかけて、まだ応答を受け取っていない変更(MemoAttempt)
// - put(カテゴリ・画像): 丸ごと今の内容にする(PUT)。画像は、大きい画像とサムネイルの両方を置く
// - delete(メモ・カテゴリ): 消す。画像では使わない(外した画像は、端末から消すときに送信待ちからも外し、サーバでは定期処理が消す)
export type OutboxOp =
  | ({ store: "memos"; op: "patch" } & MemoChange)
  | { store: "categories" | "images"; op: "put" }
  | { store: SyncedStore; op: "delete" };

// 送信待ち。メモ・カテゴリ・画像ごとに最新の1件だけ持つ(同じものを何度変えても上書きされて1件のまま)。
// 中身は持たず、送るときに store から最新の内容を読む。
// token は積むたびに変わる。送っている間に積み直されたかを見分け、新しい変更を消さないために使う。
// メモ・カテゴリでは、変更の印(ChangeToken)としてサーバにも送る。
// queuedAt は最初に積んだ時刻(ミリ秒)。送り終えるまで、積み直しても変えない(長く送れていないことに気付くため)
export type OutboxEntry = OutboxOp & { id: string; token: string; queuedAt: number };

// 書く欄の書きかけ(drafts.svelte.ts)。id は、追加したときにメモの ID になる(追加し終えた書きかけを、見分けて消すため。putMemo)。
// owner は、書いているタブの印。付けた画像の中身は、メモの画像と同じ置き場所(images)に置き、追加したメモが、同じ ID のまま引き継ぐ(dropDraft)
export type StoredDraft = {
  id: string;
  owner: string;
  categoryId: string | null;
  body: string;
  images: MemoImage[];
  updatedAt: number;
};

// 打った文字のうち、置き場所(memos・categories)に書き終えたと分かっていないもの(メモの本文か、カテゴリの名前)。keepUnsaved を参照
// leftEmpty は、空のメモを消すところだったという印(空にしたカードから離れた・閉じた、ゴミ箱から完全に削除した)。
// text は、空にしたことをもう保存していれば省く(その後に書かれた本文を、空に戻さないように)。空のメモを全て消すと、書き直そうと空にして、アプリに止められたメモ(新しい版が出た等。card-focus.svelte.ts)まで消えるため、消すときだけ付ける
export type Unsaved = { id: string; updatedAt: number } & (
  | { store: "categories"; text: string; leftEmpty?: undefined }
  | { store: "memos"; text: string; leftEmpty?: boolean }
  | { store: "memos"; text?: undefined; leftEmpty: true }
);

export interface MeepDB extends DBSchema {
  memos: {
    key: string;
    value: Memo;
  };
  categories: {
    key: string;
    value: Category;
  };
  images: {
    key: [string, ImageKind];
    value: StoredImage;
  };
  outbox: {
    key: string;
    value: OutboxEntry;
  };
  // 同期の状態と、書きかけと、書き終えたと分かっていない文字(Unsaved)。
  // 同期の状態は、サーバからどの番号まで受け取ったか(数)を、メモ・カテゴリごとに持つ(メモだけをページに分けて受け取り、続きがある間は、メモの番号だけが遅れるため)。
  // 初めての受け取りの途中で、続きがまだ残っている間は、その印(1)も持つ。
  // ほかの2つは、置き場所を足すと版が上がって端末のデータが全部消えるため、ここに置く。
  // それらを知らない古い版は、知っているものだけを名前で読むため、並んでいても困らない
  // (Unsaved を知らない版と並んで動く間・その版に戻した間だけは、その版が新しい本文を書いても Unsaved が消えず、残した古い文字が後から重なりうる)
  meta: {
    key: SeqKey | MoreKey | DraftKey | UnsavedKey;
    value: number | StoredDraft | Unsaved;
  };
}

type SeqKey = `${SyncedStore}Seq`;
type MoreKey = `${SyncedStore}More`;
type DraftKey = `draft:${string}`;

export function draftKey(id: string): DraftKey {
  return `draft:${id}`;
}

// ID は、メモとカテゴリで重ならない
type UnsavedKey = `unsaved:${string}`;

export function unsavedKey(id: string): UnsavedKey {
  return `unsaved:${id}`;
}

export function dropUnsaved<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
): Promise<void> {
  return meta.delete(unsavedKey(id));
}

export const unsavedKeys = () => IDBKeyRange.bound(unsavedKey(""), unsavedKey("\uffff"));
export const draftKeys = () => IDBKeyRange.bound(draftKey(""), draftKey("\uffff"));

// データの形を変えても、コードが古い形も一緒に読めるなら、上げない(AGENTS.md の「Hard rules」)。
// 上げると、どの端末でも全部消して今の形で作り直し、まだ送っていない変更と書きかけのメモは失われる
export const DB_VERSION = 9;
