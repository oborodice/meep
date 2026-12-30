import type { IDBPObjectStore, StoreNames } from "idb";
import { MEMO_FIELDS, type MemoField } from "../api";
import { IMAGE_KINDS } from "../image";
import type { Memo } from "../memo";
import { connection, isClosed, untilDone } from "./connection";
import { listeners } from "./listeners";
import {
  draftKeys,
  unsavedKeys,
  type MeepDB,
  type MemoAttempt,
  type MemoChange,
  type OutboxEntry,
  type OutboxOp,
  type OutboxStore,
  type StoredDraft,
  type Unsaved,
} from "./schema";

export async function getOutbox(): Promise<OutboxEntry[]> {
  return (await connection()).getAll("outbox");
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

// 書きかけを消すのに使う、同じトランザクションの中の置き場所(書きかけと、付けた画像)
export type DraftCleanupStores<T extends StoreNames<MeepDB>[]> = ImageCleanupStores<T> & {
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">;
};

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

// 端末に、大きい画像とサムネイルの両方があるか
export async function hasImage<T extends StoreNames<MeepDB>[]>(
  images: IDBPObjectStore<MeepDB, T, "images", "readwrite">,
  id: string,
): Promise<boolean> {
  const keys = await Promise.all(IMAGE_KINDS.map((kind) => images.getKey([id, kind])));
  return !keys.includes(undefined);
}

// 端末にある画像を、送信待ちに積む。同じトランザクションの中で呼ぶ。送る処理には知らせない
export async function queueImage<T extends StoreNames<MeepDB>[]>(
  outbox: IDBPObjectStore<MeepDB, T, "outbox", "readwrite">,
  id: string,
): Promise<void> {
  await outbox.put({
    id,
    store: "images",
    op: "put",
    token: crypto.randomUUID(),
    queuedAt: Date.now(),
  });
}

// サーバに置かれていないと分かった画像を、送信待ちに積み直す(端末に大きい画像とサムネイルの両方が残っているものだけ)。
// 積み直したら true。送る処理が、その場で送るため、送る処理への知らせ(onQueued)は出さない
export async function requeueImages(ids: readonly string[]): Promise<boolean> {
  const tx = (await connection()).transaction(["images", "outbox"], "readwrite");
  const images = tx.objectStore("images");
  const outbox = tx.objectStore("outbox");
  const queue = async () => {
    let queued = false;
    for (const id of ids) {
      if (!(await hasImage(images, id))) continue;
      await queueImage(outbox, id);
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
