import { deleteDB, openDB, type DBSchema, type IDBPObjectStore, type StoreNames } from "idb";
import {
  MEMO_FIELDS,
  pickFields,
  type MemoField,
  type Remote,
  type RemoteCategory,
  type RemoteMemo,
} from "./api";
import type { Category } from "./category";
import { IMAGE_KINDS, type ImageKind, type MemoImage } from "./image";
import { isEmptyMemo, type Memo } from "./memo";

// サーバと同期するもの(ストアの名前と、入れる形)。どれも ID で見分け、同じ仕組みで送り・受け取る
export type Synced = { memos: Memo; categories: Category };
export type SyncedStore = keyof Synced;

// 端末に残す画像。大きい画像とサムネイルを、別々に1つずつ持つ(ほかの端末で付けた画像は、出したものだけを持つため)。
// 自分で付けた画像も、サーバから読んだ画像も、ここに残す。画像を出すときは、いつもここを通す。
// 中身は Blob でなく、バイト列(bytes)と形式(type)で持つ。Safari のプライベートブラウズでは、Blob を保存できないため。
// 前に残した画像は Blob(blob)のまま。読むときに両方を受け付け、版は上げない(上げると、端末のデータが全部消えるため)
export type StoredImage = { id: string; kind: ImageKind } & (
  | { bytes: ArrayBuffer; type: string }
  | { blob: Blob }
);

export async function toStoredImage(id: string, kind: ImageKind, blob: Blob): Promise<StoredImage> {
  return { id, kind, bytes: await blob.arrayBuffer(), type: blob.type };
}

export function fromStoredImage(stored: StoredImage): Blob {
  return "blob" in stored ? stored.blob : new Blob([stored.bytes], { type: stored.type });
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
// owner は、書いているタブの印。付けた画像の中身は、メモの画像と同じ置き場所(images)に、別の ID で置く
export type StoredDraft = {
  id: string;
  owner: string;
  categoryId: string | null;
  body: string;
  images: MemoImage[];
  updatedAt: number;
};

// 書きかけに付けた画像の、中身も合わせたもの
export type DraftImage = MemoImage & Readonly<Record<ImageKind, Blob>>;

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
  // 同期の状態は、サーバからどの番号まで受け取ったか(数)を、メモ・カテゴリごとに持つ(受け取る API が別のため)。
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

export const unsavedKeys = () => IDBKeyRange.bound(unsavedKey(""), unsavedKey("\uffff"));
export const draftKeys = () => IDBKeyRange.bound(draftKey(""), draftKey("\uffff"));

// 受け取った変更のうち、端末に反映したもの
export type AppliedChanges<T = Memo> = { saved: T[]; deleted: string[] };

// データの形を変えたら、バージョンを上げる。
// 開発中は、上げたら全部消して今の形で作り直す(手元のデータは消える)。
// 毎日使い始めて端末に大事なメモが乗るようになったら、この方式をやめて移し替えを書く
export const DB_VERSION = 9;

// 知らせる先の一覧。db.ts は画面も通信も知らないため、知らせを受ける側に、外から登録してもらう
export function listeners<A extends unknown[] = []>() {
  const list: ((...args: A) => void)[] = [];
  return {
    add: (listener: (...args: A) => void): void => void list.push(listener),
    // 1つが投げても、ほかの知らせる先と、知らせた側の続き(書き込みの結果を返す等)を止めないように
    notify: (...args: A): void =>
      list.forEach((listener) => {
        try {
          listener(...args);
        } catch (error) {
          console.error(error);
        }
      }),
  };
}

// 接続を閉じたか(新しい版・サインアウトに譲った)。閉じた後の書き込みは、全て失敗する(Service Worker は、次に使うときに開き直す)
let yielded = false;
// 画面が、閉じた後の書き込みの失敗を、書き直さず、知らせないために使う。
// 閉じる前に書けていなかったものを、書けていないままと伝え続けるのにも使う(sync-status.svelte.ts)。
// ほかのタブのサインアウトに譲ったときは、譲ったことを知らせない(onYielded)ため、こちらで確かめる
export function isClosed(): boolean {
  return yielded;
}

// 新しい版に譲ったこと・サインアウトでデータベースを消せなかったことを知らせる先(画面は「画面が古い」にし、書くのを止める)
const yieldedListeners = listeners();
// 譲ったことを知らせたか。後から登録した先にも、すぐ知らせる
// (起動したときに新しい版で開けなかったことは、画面の同期を始める前に分かることがあるため)
let yieldNotified = false;
export function onYielded(listener: () => void): void {
  yieldedListeners.add(listener);
  if (yieldNotified) listener();
}
function notifyYielded(): void {
  yieldNotified = true;
  yieldedListeners.notify();
}

export const DB_NAME = "meep";

// 譲った後に、次に使うときに開き直すか(Service Worker だけ。reopenAfterYielding)
let reopens = false;
export let db = open();

// Service Worker が初めに呼ぶ。譲った後も、次に使うときに開き直す。
// Service Worker は、打った内容を持たず、画面のように読み込み直されることもないため。
// 開き直さないと、ブラウザに止められるまで、裏での送信が閉じた接続で失敗し続ける
// (画面は開き直さない。古いタブが、サインアウトで消したメモ等を書き戻さないように)。
// 開き直せるのは、サインアウトで消された後だけ(空のデータベースを作り直す)。新しい版に譲った後は、
// データベースがこの版より新しくなっているため、開き直しても失敗する(新しい Service Worker に替わるまで)
export function reopenAfterYielding(): void {
  reopens = true;
}

// 付けた画像の中身を、バイト列に読み終えるまで(readImages)。読むのはトランザクションを作る前
// (作った後に待つと、その間にトランザクションが終わってしまうため)
let imagesRead: Promise<unknown> = Promise.resolve();

// 譲った後なら、開き直してから返す。
// 付けた画像を読み終えるまで待たせる。後から呼んだ読み書きが、その画像を書く前に動かないように(呼んだ順に動く)
export function connection(): ReturnType<typeof open> {
  if (yielded && reopens) {
    yielded = false;
    db = open();
  }
  const current = db;
  return imagesRead.then(() => current);
}

function open() {
  const opening = openDB<MeepDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      // 回しながら消すため、先に名前の一覧を写しておく
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name);
      db.createObjectStore("memos", { keyPath: "id" });
      db.createObjectStore("categories", { keyPath: "id" });
      db.createObjectStore("images", { keyPath: ["id", "kind"] });
      db.createObjectStore("outbox", { keyPath: "id" });
      db.createObjectStore("meta");
    },
    // 新しい版がこのデータベースを開こうとしたら、こちらの接続を閉じて譲る。
    // 古いタブや Service Worker が開いたままだと、新しい版の作り直しが待たされるため。閉じた側は、次に開いたときに新しい版で動く。
    // 閉じた後に打った内容は保存できないため、譲ったことを知らせる(黙って消えないように)
    // ほかのタブのサインアウトが消すとき(blockedVersion が null)は、まだ知らせない。消したタブがサインインの印を消し、
    // このタブは読み込み直すため(session.svelte.ts)、知らせると、その間だけ「新しいバージョンがあります」が出てしまう。
    // 消せなかったときだけ、消したタブから届く知らせで、新しい版と同じく知らせる(読み込み直されず、書き込みが失敗し続けるため)
    blocking(_, blockedVersion) {
      yielded = true;
      if (blockedVersion === null) waitForDeleteFailure();
      else notifyYielded();
      void opening.then((db) => db.close());
    },
  });
  // 既に新しい版になっていたら(新しい版の Service Worker が、交代を待つ間に開いた後に、古い画面を読み込み直した等)、
  // 新しい版に譲ったときと同じく知らせる。読み込みの失敗として知らせると、読み込み直しても同じ失敗を繰り返すため
  // (古いと知らせれば、更新ボタンから新しい版に替われる)
  opening.catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "VersionError") {
      yielded = true;
      notifyYielded();
    }
  });
  return opening;
}

export async function getAllMemos(): Promise<Memo[]> {
  return (await connection()).getAll("memos");
}

export async function getMemo(id: string): Promise<Memo | undefined> {
  return (await connection()).get("memos", id);
}

// その ID のメモを、1つのトランザクションで読む(端末にないものは除く)
export function getMemosByIds(ids: readonly string[]): Promise<Memo[]> {
  return getByIds("memos", ids);
}

export function getCategoriesByIds(ids: readonly string[]): Promise<Category[]> {
  return getByIds("categories", ids);
}

export async function getByIds<S extends SyncedStore>(
  storeName: S,
  ids: readonly string[],
): Promise<Synced[S][]> {
  const store = (await connection()).transaction(storeName).store;
  const rows = await Promise.all(ids.map((id) => store.get(id)));
  // ストアの名前から、入れる形を型で引けないため
  return rows.filter((row) => row !== undefined) as Synced[S][];
}

export async function getAllCategories(): Promise<Category[]> {
  return (await connection()).getAll("categories");
}

export async function getCategory(id: string): Promise<Category | undefined> {
  return (await connection()).get("categories", id);
}

// 端末に残した画像。なければ undefined
export async function getImage(id: string, kind: ImageKind): Promise<Blob | undefined> {
  const stored = await (await connection()).get("images", [id, kind]);
  return stored && fromStoredImage(stored);
}

// サーバから読んだ画像を、端末に残す。送信待ちには積まない(サーバから来たものを送り返さないため)。
// 付いているメモ(memoId)が、もう端末にない・もうその画像を持っていなければ残さない
// (読んでいる間に受け取りで外れた画像を書き戻すと、誰も片付けないため)。
// 外す受け取りと前後しないよう、1つのトランザクションで調べて書く
export async function putReceivedImage(
  memoId: string,
  id: string,
  kind: ImageKind,
  blob: Blob,
): Promise<void> {
  const stored = await toStoredImage(id, kind, blob);
  const tx = (await connection()).transaction(["memos", "images"], "readwrite");
  const write = async () => {
    const memo = await tx.objectStore("memos").get(memoId);
    if (memo?.images.some((image) => image.id === id)) {
      await tx.objectStore("images").put(stored);
    }
  };
  await untilDone(tx, write);
}

// サーバからどの番号まで受け取ったか(メモ・カテゴリごと。まだなら 0)
export async function getSeq(store: SyncedStore): Promise<number> {
  // 名前から、入れる形を型で引けないため
  return ((await (await connection()).get("meta", `${store}Seq`)) as number | undefined) ?? 0;
}

// サーバから一度でも、続きがなくなるまで受け取ったか。受け取ると、変更がなくても番号を覚えるため、番号が 0 のまま(何も作っていないアカウント)でも分かる
export async function hasReceived(store: SyncedStore): Promise<boolean> {
  const meta = (await connection()).transaction("meta").store;
  const [seq, more] = await Promise.all([meta.get(`${store}Seq`), meta.get(`${store}More`)]);
  return seq !== undefined && more === undefined;
}

// サーバから受け取ったメモの変更を反映し、受け取った番号を覚える(1つのトランザクション)。
// - 削除されたメモは消す。送信待ちに手元の編集があっても消す(削除を優先する)。付いていた画像も端末から消す
// - 送信待ちにあるメモは上書きしない(まだ送っていない手元の変更を優先する。送れば、変えた項目は後から届いた方として勝つ)
// - 上書きしたメモから外れた画像(ほかの端末で外した)は、端末から消す
// - 違う本文を受け取ったメモの Unsaved は、本文を送信待ちにしていなければ消す(keepUnsaved)
// more は、続きがまだ残っているか(hasReceived のために覚える)
export function applyRemoteMemos(
  remote: RemoteMemo[],
  seq: number,
  more = false,
): Promise<AppliedChanges> {
  return applyRemoteTo("memos", remote, seq, more);
}

// カテゴリの変更を、メモと同じ決まりで反映する
export function applyRemoteCategories(
  remote: RemoteCategory[],
  seq: number,
): Promise<AppliedChanges<Category>> {
  return applyRemoteTo("categories", remote, seq, false);
}

async function applyRemoteTo<S extends SyncedStore>(
  storeName: S,
  remote: Remote<Synced[S]>[],
  seq: number,
  more: boolean,
): Promise<AppliedChanges<Synced[S]>> {
  const tx = (await connection()).transaction([storeName, "images", "outbox", "meta"], "readwrite");
  const store = tx.objectStore(storeName);
  const outbox = tx.objectStore("outbox");
  const applied: AppliedChanges<Synced[S]> = { saved: [], deleted: [] };
  const cleanup = { images: tx.objectStore("images"), outbox };
  // メモなら、外れた画像を端末から消す(カテゴリは画像を持たない)
  const dropImages = async (id: string, next: readonly MemoImage[]) => {
    if (storeName !== "memos") return;
    const current = (await store.get(id)) as Memo | undefined;
    await dropRemovedImages(cleanup, current?.images ?? [], next);
  };

  const meta = tx.objectStore("meta");
  const write = async () => {
    // ほとんどいつも空のため、先に1度だけ調べる(初めての受け取りでは、数千件が届く)
    const unsaved = new Set(await meta.getAllKeys(unsavedKeys()));
    const dropOldUnsaved = async (next: Synced[S]) => {
      if (!unsaved.has(unsavedKey(next.id))) return;
      const current = (await store.get(next.id)) as Synced[S] | undefined;
      if (current && textOf(storeName, current) !== textOf(storeName, next))
        await dropUnsaved(meta, next.id);
    };
    for (const { deletedAt, ...rest } of remote) {
      // deletedAt を外した残りが、端末に入れる形
      const item = rest as unknown as Synced[S];
      if (deletedAt !== null) {
        await dropImages(item.id, []);
        await Promise.all([
          store.delete(item.id),
          outbox.delete(item.id),
          // 残すと、サインアウトが、送れていないものとして数える
          dropUnsaved(meta, item.id),
        ]);
        applied.deleted.push(item.id);
        continue;
      }
      const entry = await outbox.get(item.id);
      // 本文を送っていない変更があるメモは、本文も手元のものを優先する(ほかの項目だけなら、受け取った新しい本文を、残した文字で戻さない)
      const textWaits = entry?.op === "patch" ? entry.changed.includes("body") : entry;
      if (!textWaits) await dropOldUnsaved(item);
      if (!entry) {
        await dropImages(item.id, (item as Memo).images);
        await store.put(item);
        applied.saved.push(item);
      }
    }
    // 印は、初めての受け取りの途中だけに付ける(一度でも受け取り終えた端末は、後の受け取りが途中で切れても、受け取ったことがあるまま)
    if (!more) await meta.delete(`${storeName}More`);
    else if ((await meta.get(`${storeName}Seq`)) === undefined)
      await meta.put(1, `${storeName}More`);
    await meta.put(seq, `${storeName}Seq`);
  };
  await untilDone(tx, write);
  return applied;
}

// トランザクションの中の書き込み(work)を、トランザクションが終わるまで待ち、work の結果を返す。
// 途中で失敗する(トランザクションが取り消される)と、書き込みも tx.done も失敗する。
// 書き込みの失敗で先に抜けると tx.done の失敗を誰も受けず、処理されなかったエラーになるため、両方を一緒に待つ
export async function untilDone<T>(
  tx: { done: Promise<void> },
  work: () => Promise<T>,
): Promise<T> {
  const [result] = await Promise.all([work(), tx.done]);
  return result;
}

export async function getOutbox(): Promise<OutboxEntry[]> {
  return (await connection()).getAll("outbox");
}

// メモを送り始める。送る内容と、送りかけた変更のほかに、その後の変更も残っているか(hasNewer)を返す。
// 送りかけた変更があれば、先にそれを送り直す。なければ、今の変更を、送りかけたと覚えてから送る。
// 端末にもうない・もう送り終えたなら undefined
export async function startSendingMemo(
  id: string,
): Promise<(MemoAttempt & { memo: Memo; hasNewer: boolean }) | undefined> {
  const tx = (await connection()).transaction(["memos", "outbox"], "readwrite");
  const outbox = tx.objectStore("outbox");
  const [memo, entry] = await Promise.all([tx.objectStore("memos").get(id), outbox.get(id)]);
  if (!memo || entry?.op !== "patch") return undefined;

  const { token, changed, attempt } = entry;
  if (attempt && attempt.changed.length > 0)
    return { ...attempt, memo, hasNewer: attempt.token !== token };
  try {
    await untilDone(tx, () => outbox.put({ ...entry, attempt: { token, changed } }));
  } catch (error) {
    // 覚えられなくても(容量の不足等)送る。止めると、空きができるまで何も送れなくなるため
    console.error(error);
  }
  return { token, changed, memo, hasNewer: false };
}

function without(fields: readonly MemoField[], removed: readonly MemoField[]): MemoField[] {
  return fields.filter((field) => !removed.includes(field));
}

// 送り終えた変更を、送信待ちから消す。送っている間・送りかけた後に積み直されていたら(token が違えば)、
// 送り終えた項目だけを外し、その後の変更は残す
export async function removeOutboxEntry({
  id,
  token,
}: Pick<OutboxEntry, "id" | "token">): Promise<void> {
  const tx = (await connection()).transaction("outbox", "readwrite");
  const current = await tx.store.get(id);
  if (current?.token === token) await tx.store.delete(id);
  else if (current?.op === "patch" && current.attempt?.token === token) {
    const { attempt, ...newer } = current;
    const changed = without(current.changed, attempt.changed);
    await (changed.length > 0 ? tx.store.put({ ...newer, changed }) : tx.store.delete(id));
  }
  await tx.done;
}

// 送信待ちに積んだことを知らせる先(送る処理)
const queuedListeners = listeners();
export const onQueued = queuedListeners.add;

// 書き込み(settleWrite)が失敗したことを、書く置き場所と一緒に知らせる先(容量の不足等)。新しい版に譲った後の失敗は、譲ったことで伝えるため知らせない
const writeFailedListeners = listeners<[OutboxStore]>();
export const onWriteFailed = writeFailedListeners.add;

// 書き込みに使うトランザクションの置き場所。書くもの・画像(メモの書き込みで外れた画像を消すため)・送信待ち・meta(書きかけは追加したら、Unsaved は書いたら・消したら消すため)
export type WriteStores<S extends OutboxStore> = (S | "images" | "outbox" | "meta")[];
type Store<S extends OutboxStore> = IDBPObjectStore<MeepDB, WriteStores<S>, S, "readwrite">;

// 外れた画像を消すのに使う、同じトランザクションの中の置き場所(画像・送信待ち)
export type ImageCleanupStores<T extends StoreNames<MeepDB>[]> = {
  images: IDBPObjectStore<MeepDB, T, "images", "readwrite">;
  outbox: IDBPObjectStore<MeepDB, T, "outbox", "readwrite">;
};

// メモ・書きかけに付いていた画像(before)のうち、次に付ける画像(next)にないものを、端末から消す(大きい画像とサムネイルの両方)。
// まだ送っていなければ、送信待ちからも外す(どのメモにも付いていない画像を、サーバに送らないように)。
// 1枚の画像は1つのメモ・書きかけにしか付かないため、ほかを調べずに消してよい。
// 書き込みと同じトランザクションの中で呼ぶ(メモと画像の片方だけ変わらないように)
export async function dropRemovedImages<T extends StoreNames<MeepDB>[]>(
  { images, outbox }: ImageCleanupStores<T>,
  before: readonly MemoImage[],
  next: readonly MemoImage[],
): Promise<void> {
  const kept = new Set(next.map((image) => image.id));
  const removed = before.filter((image) => !kept.has(image.id)).map((image) => image.id);
  await Promise.all(
    removed.flatMap((imageId) => [
      ...IMAGE_KINDS.map((kind) => images.delete([imageId, kind])),
      outbox.delete(imageId),
    ]),
  );
}

// 書きかけを消すのに使う、同じトランザクションの中の置き場所(書きかけと、付けた画像)
export type DraftCleanupStores<T extends StoreNames<MeepDB>[]> = ImageCleanupStores<T> & {
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">;
};

// 名前から、入れる形を型で引けないため、ここで形を決める(getSeq と同じ)
async function getDraft<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
): Promise<StoredDraft | undefined> {
  return (await meta.get(draftKey(id))) as StoredDraft | undefined;
}

export function dropUnsaved<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
): Promise<void> {
  return meta.delete(unsavedKey(id));
}

// Unsaved に入れる文字
function textOf<S extends SyncedStore>(store: S, row: Synced[S]): string {
  return store === "memos" ? (row as Memo).body : (row as Category).name;
}

// 書きかけを、付けた画像と一緒に消す。なければ何もしない
export async function dropDraft<T extends StoreNames<MeepDB>[]>(
  { meta, ...cleanup }: DraftCleanupStores<T>,
  id: string,
): Promise<void> {
  const draft = await getDraft(meta, id);
  if (!draft) return;
  await dropRemovedImages(cleanup, draft.images, []);
  await meta.delete(draftKey(id));
}

// メモ・カテゴリ・画像への書き込みと送信待ちへの積み込みを、1つのトランザクションで行う(片方だけ残らないように)。
// op は、書き込みの結果(written)と、まだ送っていない前の送信待ち(current)から、送信待ちで何をするかを決める
// (undefined なら積まない。何も書かなかったとき用で、送る処理にも知らせない)。
// 保存は裏で行い、呼び出し側を待たせない。失敗はコンソールに出し、知らせる(onWriteFailed)。
// 返す Promise は、書き込み終えたら、書き込みの結果(written)で解決する(失敗しても拒否せず、undefined で解決する。書き込みの最中かを知りたい呼び出し側のため)
export function writeWithOutbox<S extends OutboxStore, R>(
  storeName: S,
  id: string,
  write: (store: Store<S>, cleanup: DraftCleanupStores<WriteStores<S>>) => Promise<R>,
  // 書く置き場所(storeName)と違う置き場所の送信待ちは、型チェックで弾く
  op: (
    written: R,
    current: OutboxEntry | undefined,
  ) => (OutboxOp & { store: NoInfer<S> }) | undefined,
): Promise<R | undefined> {
  const token = crypto.randomUUID();
  const now = Date.now();
  return settleWrite(
    storeName,
    connection().then((db) => {
      const tx = db.transaction([storeName, "images", "outbox", "meta"], "readwrite");
      const outbox = tx.objectStore("outbox");
      const cleanup = { images: tx.objectStore("images"), outbox, meta: tx.objectStore("meta") };
      const queue = async () => {
        const [written, current] = await Promise.all([
          write(tx.objectStore(storeName), cleanup),
          outbox.get(id),
        ]);
        const next = op(written, current);
        if (!next) return { written, queued: false };
        await outbox.put({
          ...next,
          id,
          token,
          // まだ送っていない前の変更があれば、その積んだ時刻を引き継ぐ
          queuedAt: current?.queuedAt ?? now,
        });
        return { written, queued: true };
      };
      return untilDone(tx, queue);
    }),
  );
}

// 書き込み(writing)が終わったら、送信待ちに積んだこと(queued)か、失敗したことを知らせ、書き込みの結果(written。失敗なら undefined)で解決する
export function settleWrite<R>(
  storeName: OutboxStore,
  writing: Promise<{ written: R; queued: boolean }>,
): Promise<R | undefined> {
  return writing.then(
    ({ written, queued }) => {
      // 書き込めた後のため、知らせる先が投げても、書き込みの失敗とはしない
      if (queued) queuedListeners.notify();
      return written;
    },
    (error: unknown) => {
      console.error(error);
      if (!isClosed()) writeFailedListeners.notify(storeName);
      return undefined;
    },
  );
}

// 端末に保存したものを、データベースごと全部消す(サインアウトしたとき)。
// 中身を空にするだけでは、ほかのタブ(・Service Worker)が、消した後に保存を待っていたメモ等を書き戻せるため、
// ほかの接続には、新しい版のときと同じく譲って閉じてもらい(blocking)、閉じ終えてから消す。このタブの接続も閉じる
// (この後の書き込みは失敗するが、読み込み直す前のため、失敗としては知らせない)。
// 消せなかったときは、読み込み直さず、この後の書き込みが黙って失敗し続けるため、新しい版に譲ったときと同じく知らせる
// (画面は古いことにして、書くのを止め、読み込み直して開き直すよう促す)
export async function deleteDatabase(): Promise<void> {
  yielded = true;
  try {
    // 今の接続を閉じる(connection() は、譲った後の Service Worker では、新しく開いてしまう)
    (await db).close();
    await deleteDB(DB_NAME);
  } catch (error) {
    notifyYielded();
    const channel = new BroadcastChannel(DELETE_FAILED_CHANNEL);
    channel.postMessage(null);
    channel.close();
    throw error;
  }
}

// サインアウトでデータベースを消せなかったことを、譲ったほかのタブに伝える知らせの名前
const DELETE_FAILED_CHANNEL = "meep-db-delete-failed";

// 譲ったときに聞き始める(読み込んだだけで、通り道を開いたままにしないように)
function waitForDeleteFailure(): void {
  const channel = new BroadcastChannel(DELETE_FAILED_CHANNEL);
  channel.addEventListener("message", () => {
    channel.close();
    notifyYielded();
  });
}

// サーバに置かれていないと分かった画像を、送信待ちに積み直す(端末に大きい画像とサムネイルの両方が残っているものだけ)。
// 積み直したら true。送る処理が、その場で送るため、送る処理への知らせ(onQueued)は出さない
export async function requeueImages(ids: readonly string[]): Promise<boolean> {
  const tx = (await connection()).transaction(["images", "outbox"], "readwrite");
  const images = tx.objectStore("images");
  const outbox = tx.objectStore("outbox");
  const now = Date.now();
  const queue = async () => {
    let queued = false;
    for (const id of ids) {
      const kept = await Promise.all(IMAGE_KINDS.map((kind) => images.getKey([id, kind])));
      if (kept.includes(undefined)) continue;
      await outbox.put({
        id,
        store: "images",
        op: "put",
        token: crypto.randomUUID(),
        queuedAt: now,
      });
      queued = true;
    }
    return queued;
  };
  return untilDone(tx, queue);
}

// まだ送り終えていない前の変更(current)に、今回変えた項目を足し合わせる。前が削除・なしなら、今回の分だけ
export function mergeChange(current: OutboxEntry | undefined, changed: MemoField[]): MemoChange {
  if (current?.op !== "patch") return { changed };
  const { attempt } = current;
  return {
    changed: MEMO_FIELDS.filter(
      (field) => current.changed.includes(field) || changed.includes(field),
    ),
    ...(attempt && { attempt: { ...attempt, changed: without(attempt.changed, changed) } }),
  };
}

// 前に端末にあったメモ(before)から、変わった項目の名前。端末になかった(新しいメモ)なら全部
function changedFields(before: Memo | undefined, after: Memo): MemoField[] {
  if (!before) return [...MEMO_FIELDS];
  return MEMO_FIELDS.filter((field) =>
    field === "images"
      ? JSON.stringify(before.images) !== JSON.stringify(after.images)
      : before[field] !== after[field],
  );
}

// メモを保存する。fields は手元で変えた項目で、端末の今の行に、その項目だけを重ねて書く(省くと全部)。
// 変えていない項目は今の行のまま残す(保存より先に、受け取りがほかの端末の変更を書いていても、古い値で戻さないように)。
// 端末になければ、全部の項目を渡したとき(新しいメモ)だけ、メモをそのまま書く。一部の項目だけなら、ほかのタブや受け取りで
// 消された後のため、何も書かない(書くと消したメモが戻り、まだ送っていない削除も送信待ちから消えて、どの端末でも戻るため)。
// 新しいメモなら、同じ ID の書きかけを一緒に消す(別々に書くと、間で閉じたときに、追加したメモが書きかけにも残って2つになるか、
// どちらにも残らないため)。
// 前に付いていて外れた画像は、端末から消す。送信待ちには、前の内容から変わった項目を覚える(サーバで、その項目だけを書き換えるため)。
// 返す Promise は、書いた行(written)・消された後で何も書かなかった(gone)・失敗した(failed)のどれかで解決する
type PutMemoResult = { kind: "written"; memo: Memo } | { kind: "gone" } | { kind: "failed" };

export function putMemo(
  memo: Memo,
  fields: readonly MemoField[] = MEMO_FIELDS,
): Promise<PutMemoResult> {
  return writeWithOutbox(
    "memos",
    memo.id,
    async (memos, cleanup) => {
      // 消された後でも消す(残すと、サインアウトが、送れていないものとして数える)
      if (fields.includes("body")) await dropUnsaved(cleanup.meta, memo.id);
      const before = await memos.get(memo.id);
      if (!before && MEMO_FIELDS.some((field) => !fields.includes(field))) return null;
      const next = before ? { ...before, ...pickFields(memo, fields) } : memo;
      await dropRemovedImages(cleanup, before?.images ?? [], next.images);
      if (!before) await dropDraft(cleanup, memo.id);
      await memos.put(next);
      return { next, changed: changedFields(before, next) };
    },
    (written, current) =>
      written
        ? { store: "memos", op: "patch", ...mergeChange(current, written.changed) }
        : undefined,
  ).then((written): PutMemoResult => {
    if (written === null) return { kind: "gone" };
    if (written === undefined) return { kind: "failed" };
    return { kind: "written", memo: written.next };
  });
}

// メモを消す。付いていた画像も、端末から消す。同じ ID の書きかけも消す(追加したメモを一度も書けないまま消したときに、書きかけに戻らないように)。
// 返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export async function deleteMemo(id: string): Promise<boolean> {
  const written = await writeWithOutbox(
    "memos",
    id,
    async (memos, cleanup) => {
      await dropRemovedImages(cleanup, (await memos.get(id))?.images ?? [], []);
      await memos.delete(id);
      await dropDraft(cleanup, id);
      await dropUnsaved(cleanup.meta, id);
      return true;
    },
    () => ({ store: "memos", op: "delete" }),
  );
  return written === true;
}

// 新しいカテゴリを保存し、送信待ちに積む。足してすぐ画面がなくなっても(読み込み直した等)残るように、何も読まずに書き、
// すぐ締め切る(commit)。読むと、返事を待つ間に画面がなくなり、書き込みごと取り消される。
// 新しい ID のため、読んで引き継ぐもの(前の送信待ち)はない(書き終える前に名前を変えて書き直すと、積んだ時刻だけが、その分新しくなる)
function putNewCategory(category: Category): Promise<true | undefined> {
  const queuedAt = Date.now();
  return settleWrite(
    "categories",
    connection().then(async (db) => {
      const tx = db.transaction(["categories", "outbox", "meta"], "readwrite");
      const writes = [
        tx.objectStore("categories").put(category),
        tx.objectStore("outbox").put({
          store: "categories",
          op: "put",
          id: category.id,
          token: crypto.randomUUID(),
          queuedAt,
        }),
        // 書き終える前に名前を変えていれば、その名前を残してある(keepUnsaved)
        dropUnsaved(tx.objectStore("meta"), category.id),
      ];
      tx.commit();
      await Promise.all([...writes, tx.done]);
      return { written: true as const, queued: true };
    }),
  );
}

// カテゴリを保存する。端末になければ、新しいカテゴリ(isNew)のときだけ書く。そうでなければ、ほかのタブや受け取りで
// 消された後のため、何も書かない(書くと消したカテゴリが戻り、まだ送っていない削除も送信待ちから消えて、どの端末でも戻るため)。
// 返す Promise は、書いた(written)・消された後で何も書かなかった(gone)・失敗した(failed)のどれかで解決する
export async function putCategory(
  category: Category,
  isNew: boolean,
): Promise<"written" | "gone" | "failed"> {
  const written = isNew
    ? await putNewCategory(category)
    : await writeWithOutbox(
        "categories",
        category.id,
        async (categories, { meta }) => {
          await dropUnsaved(meta, category.id);
          if (!(await categories.getKey(category.id))) return false;
          await categories.put(category);
          return true;
        },
        (written) => (written ? { store: "categories", op: "put" } : undefined),
      );
  if (written === undefined) return "failed";
  return written ? "written" : "gone";
}

// カテゴリを消す。返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export async function deleteCategory(id: string): Promise<boolean> {
  const written = await writeWithOutbox(
    "categories",
    id,
    async (categories, { meta }) => {
      await categories.delete(id);
      await dropUnsaved(meta, id);
      return true;
    },
    () => ({ store: "categories", op: "delete" }),
  );
  return written === true;
}

// 打った文字を、読まずに書き、すぐ締め切る(commit)。画面がなくなる直前に始めても残るように。
// ふつうの保存は、先に今の行を読むため、その返事を待つ間に画面がなくなると残らない。読まずに行ごと書くと、
// ほかで消した・戻した・直したメモを、このタブの古い行で上書きしてしまうため、文字だけを別に置き、次に開いたときに今の行に重ねる(takeUpUnsaved)。
// いつ消すかの決まりは、docs/ARCHITECTURE.md の Client data and sync(受け取った行の本文が同じままなら、変えていないため残す)。
// 同じ画面の meta のトランザクションが先に動いていると、待つ間に画面がなくなり、残らない。そのため、保存を始めるより前に呼ぶ。
// Chromium では、30秒より長く何も書いていないと、空き容量を調べ直す間に画面がなくなり、残らないことが多い(2026-12-28 に、35秒空けて
// 読み込み直すと、残ったのは14回中2回。25秒なら14回とも残った)。そのため、打ち始めにも書いておく
export function keepUnsaved(unsaved: Unsaved): void {
  // 譲った後は、書けないのが当たり前のため、失敗を出さない
  if (isClosed()) return;
  // connection() と違い、画像を読み終えるのは待たない(待つ間に画面がなくなるため。先に頼んだ保存が後から動いて
  // これを消しても、画面があれば、続きは次の保存が書く)
  void db
    .then(async (db) => {
      const tx = db.transaction("meta", "readwrite");
      const put = tx.store.put(unsaved, unsavedKey(unsaved.id));
      tx.commit();
      await Promise.all([put, tx.done]);
    })
    .catch((error: unknown) => console.error(error));
}

// 空にして離れた印(leftEmpty)を捨てる。印のない、保存し終えずに残った本文は、まだ重ねていないため残す
export async function forgetLeftEmpty(id: string): Promise<void> {
  try {
    const tx = (await connection()).transaction("meta", "readwrite");
    const unsaved = (await tx.store.get(unsavedKey(id))) as Unsaved | undefined;
    await Promise.all([unsaved?.leftEmpty && tx.store.delete(unsavedKey(id)), tx.done]);
  } catch (error) {
    console.error(error);
  }
}

export async function getUnsaved(): Promise<Unsaved[]> {
  return (await (await connection()).getAll("meta", unsavedKeys())) as Unsaved[];
}

// 画面がなくなって残った文字を、今の行に重ねて保存し、送信待ちに積む。行がもうなければ捨てる。返すのは、行が変わったものの ID。
// typedAfter より後に打ったものだけにする(省くと全部)。except は、重ねずに残すものの ID。
// 空にして離れたメモ(leftEmpty)は、removesEmpty なら、今も空で、送っていない変更もなければ消す(消したものの ID も返す)。そうでなければ、印を残す
export async function takeUpUnsaved(
  store: SyncedStore,
  {
    typedAfter = 0,
    except,
    removesEmpty = false,
  }: { typedAfter?: number; except?: ReadonlySet<string>; removesEmpty?: boolean } = {},
): Promise<string[]> {
  const ids = (await getUnsaved())
    .filter((item) => item.store === store && item.updatedAt > typedAfter && !except?.has(item.id))
    .map(({ id }) => id);
  const changed = await Promise.all(
    ids.map((id) => (store === "memos" ? takeUpBody(id, removesEmpty) : takeUpName(id))),
  );
  return ids.filter((_, i) => changed[i]);
}

async function takeUpBody(id: string, removesEmpty: boolean): Promise<boolean> {
  const done = await writeWithOutbox(
    "memos",
    id,
    (memos, { outbox, meta }) =>
      takeUpText<"memos", "removed" | "written" | undefined, WriteStores<"memos">>(
        meta,
        id,
        async (unsaved) => {
          const memo = await memos.get(id);
          if (!memo) return undefined;
          const { text = memo.body, updatedAt, leftEmpty } = unsaved;
          if (leftEmpty && isEmptyMemo(text, memo.images.length)) {
            // まだ送っていない変更があると、受け取った行は重ねていない(ほかの端末で付けた画像等を知らない)。
            // 印を残し、送り終えて受け取り直した後に消す
            if (removesEmpty && !(await outbox.get(id))) {
              await memos.delete(id);
              return "removed";
            }
            // 空にしたことは、下で書く。印だけを残す
            await meta.put({ store: "memos", id, updatedAt, leftEmpty: true }, unsavedKey(id));
          }
          if (memo.body === text) return undefined;
          await memos.put({ ...memo, body: text, updatedAt: Math.max(memo.updatedAt, updatedAt) });
          return "written";
        },
      ),
    (done, current) => {
      if (!done) return undefined;
      if (done === "removed") return { store: "memos", op: "delete" };
      return { store: "memos", op: "patch", ...mergeChange(current, ["body", "updatedAt"]) };
    },
  );
  return done !== undefined;
}

function takeUpName(id: string): Promise<boolean | undefined> {
  return writeWithOutbox(
    "categories",
    id,
    (categories, { meta }) =>
      takeUpText<"categories", boolean, WriteStores<"categories">>(
        meta,
        id,
        async ({ text, updatedAt }) => {
          const category = await categories.get(id);
          if (!category || category.name === text) return false;
          await categories.put({
            ...category,
            name: text,
            updatedAt: Math.max(category.updatedAt, updatedAt),
          });
          return true;
        },
      ),
    (changed) => (changed ? { store: "categories", op: "put" } : undefined),
  );
}

// 残った文字を読み、行に重ね(write)、消す。もうなければ(ほかのタブが先に重ねた等)、何もしない
async function takeUpText<S extends SyncedStore, R, T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
  write: (unsaved: Extract<Unsaved, { store: S }>) => Promise<R>,
): Promise<R | undefined> {
  // 名前から、入れる形を型で引けないため(getDraft と同じ)
  const unsaved = (await meta.get(unsavedKey(id))) as Extract<Unsaved, { store: S }> | undefined;
  if (!unsaved) return undefined;
  await dropUnsaved(meta, id);
  return write(unsaved);
}

// 書き込む前に、画像の中身を読み始める。後から呼んだ読み書き(メモの追加・書きかけの削除等)が、読む間に先に動かないようにする
// (消した書きかけを書き戻す等)。connection() が読み終えるまで待つため、返す Promise をトランザクションの中で待ってもよい
// (もう読み終えていて、待ってもトランザクションは終わらない)
export function readImages(
  images: readonly ({ id: string } & Readonly<Record<ImageKind, Blob>>)[],
): Promise<StoredImage[]> {
  const stored = Promise.all(
    images.flatMap((image) =>
      IMAGE_KINDS.map((kind) => toStoredImage(image.id, kind, image[kind])),
    ),
  );
  // 読めなくても、ほかの読み書きは止めない(失敗は、呼んだ側の書き込みで知らせる)。先に読み始めた画像は、待たせたままにする
  imagesRead = Promise.allSettled([imagesRead, stored]);
  return stored;
}

// 付けた画像(縮めた大きい画像とサムネイル)を端末に残し、送信待ちに積む。
// 画像は作った後に変えないため、同じ ID で2度呼ぶことは考えない。
// 返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export async function putImage(
  id: string,
  images: Readonly<Record<ImageKind, Blob>>,
): Promise<boolean> {
  const stored = readImages([{ id, ...images }]);
  const written = await writeWithOutbox(
    "images",
    id,
    async (store) => Promise.all((await stored).map((image) => store.put(image))),
    () => ({ store: "images", op: "put" }),
  );
  return written !== undefined;
}

// 書きかけを保存する。前に付いていて外れた画像は消す。added は、まだ保存していない画像。
// 送信待ちには積まない(追加するまでは、この端末だけのもの)。
// 返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export function putDraft(draft: StoredDraft, added: readonly DraftImage[]): Promise<boolean> {
  const stored = readImages(added);
  return writeDraft(async ({ meta, ...cleanup }) => {
    const before = await getDraft(meta, draft.id);
    await dropRemovedImages(cleanup, before?.images ?? [], draft.images);
    await Promise.all((await stored).map((image) => cleanup.images.put(image)));
    await meta.put(draft, draftKey(draft.id));
  });
}

// 書きかけを消す(空にしたとき)。返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export function deleteDraft(id: string): Promise<boolean> {
  return writeDraft((stores) => dropDraft(stores, id));
}

async function writeDraft(
  write: (stores: DraftCleanupStores<("meta" | "images" | "outbox")[]>) => Promise<void>,
): Promise<boolean> {
  try {
    const tx = (await connection()).transaction(["meta", "images", "outbox"], "readwrite");
    const stores = {
      meta: tx.objectStore("meta"),
      images: tx.objectStore("images"),
      outbox: tx.objectStore("outbox"),
    };
    await untilDone(tx, () => write(stores));
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

// 端末にある書きかけ(どのタブのものも)
export async function getDrafts(): Promise<StoredDraft[]> {
  return (await (await connection()).getAll("meta", draftKeys())) as StoredDraft[];
}

// 端末を消すと失うもの(送信待ち・書きかけ・残った文字)を、1つのトランザクションで読む。残った文字は重ねると、書きかけは追加すると、
// 送信待ちに移るため、別々に読むと、間にほかのタブが移したものが、どちらにもないように見える(逆の順に読むと、両方にあるように見える)
export async function getAllUnsent(): Promise<{
  outbox: OutboxEntry[];
  drafts: StoredDraft[];
  unsaved: Unsaved[];
}> {
  const tx = (await connection()).transaction(["outbox", "meta"]);
  const meta = tx.objectStore("meta");
  const [outbox, drafts, unsaved] = await Promise.all([
    tx.objectStore("outbox").getAll(),
    meta.getAll(draftKeys()),
    meta.getAll(unsavedKeys()),
  ]);
  // キーの範囲から、入れる形を型で引けないため
  return { outbox, drafts: drafts as StoredDraft[], unsaved: unsaved as Unsaved[] };
}

// 書きかけを、前のタブ(draft.owner)から引き取り、付けた画像の中身と一緒に返す。
// 読んだ後に、ほかのタブが引き取った・なくなったなら undefined
export async function takeOverDraft(
  draft: StoredDraft,
  owner: string,
): Promise<{ draft: StoredDraft; images: DraftImage[] } | undefined> {
  const tx = (await connection()).transaction(["meta", "images"], "readwrite");
  const meta = tx.objectStore("meta");
  const images = tx.objectStore("images");
  return untilDone(tx, async () => {
    const current = await getDraft(meta, draft.id);
    if (current?.owner !== draft.owner) return undefined;
    const taken = { ...current, owner };
    await meta.put(taken, draftKey(draft.id));
    const read = await Promise.all(
      current.images.map(async (image) => {
        const [large, thumb] = await Promise.all(
          IMAGE_KINDS.map((kind) => images.get([image.id, kind])),
        );
        return large && thumb
          ? [{ ...image, large: fromStoredImage(large), thumb: fromStoredImage(thumb) }]
          : [];
      }),
    );
    return { draft: taken, images: read.flat() };
  });
}
