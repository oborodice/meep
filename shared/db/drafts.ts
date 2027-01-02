import type { IDBPObjectStore, StoreNames } from "idb";
import { IMAGE_KINDS, type MemoImage } from "../image";
import { isEmptyMemo } from "../memo";
import { connection, readImages, untilDone } from "./connection";
import { dropRemovedImages, type AttachedImage } from "./images";
import { queueImage, type DraftStores } from "./outbox";
import { draftKey, draftKeys, fromStoredImage, type MeepDB, type StoredDraft } from "./schema";

// 名前から、入れる形を型で引けないため、ここで形を決める(received.ts の getSeq と同じ)
async function getDraft<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
): Promise<StoredDraft | undefined> {
  return (await meta.get(draftKey(id))) as StoredDraft | undefined;
}

// 書きかけを、付けた画像と一緒に消す。なければ何もしない。
// taken は、追加したメモに付いている画像。書きかけにもあれば、端末に残したまま同じ ID でメモのものにし、送信待ちに積む
// (写してから元を消すと、写せなかったとき(容量の不足等)に、保存してあった画像まで失うため)
export async function dropDraft<T extends StoreNames<MeepDB>[]>(
  { meta, ...cleanup }: DraftStores<T>,
  id: string,
  taken: readonly MemoImage[] = [],
): Promise<void> {
  const draft = await getDraft(meta, id);
  if (!draft) return;
  await dropRemovedImages(cleanup, draft.images, taken);
  const stored = new Set(draft.images.map((image) => image.id));
  await Promise.all(
    taken
      .filter((image) => stored.has(image.id))
      .map((image) => queueImage(cleanup.outbox, image.id)),
  );
  await meta.delete(draftKey(id));
}

// 書きかけを保存する。前に付いていて外れた画像は消す。added は、まだ保存していない画像。
// draft の画像のうち、端末にも added にもないもの(容量の不足等で、まだ保存できていない)は、付けずに書く(中身がどこにもない画像を指さないように)。
// 端末にあるかは、書くときに調べる(呼んだ後に、先の保存が書き終えた画像を、外れたものとして消さないように)。
// 本文もなく、付ける画像も残らなければ、書かずに消す(空の書きかけを、次のタブが、前からある書きかけより先に引き取らないように)。
// 送信待ちには積まない(追加するまでは、この端末だけのもの)。
// 返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export function putDraft(draft: StoredDraft, added: readonly AttachedImage[]): Promise<boolean> {
  const reading = readImages(added);
  return writeDraft(async ({ meta, ...stores }) => {
    // 消す前に待つ(readImages)
    const addedRows = await reading;
    const before = (await getDraft(meta, draft.id))?.images ?? [];
    await dropRemovedImages(stores, before, draft.images);
    await Promise.all(addedRows.map((image) => stores.images.put(image)));
    const stored = new Set([...before, ...added].map((image) => image.id));
    const images = draft.images.filter((image) => stored.has(image.id));
    const key = draftKey(draft.id);
    await (isEmptyMemo(draft.body, images.length)
      ? meta.delete(key)
      : meta.put({ ...draft, images }, key));
  });
}

// 書きかけを消す(空にしたとき)。返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export function deleteDraft(id: string): Promise<boolean> {
  return writeDraft((stores) => dropDraft(stores, id));
}

async function writeDraft(
  write: (stores: DraftStores<("meta" | "images" | "outbox")[]>) => Promise<void>,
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

// 書きかけを、前のタブ(draft.owner)から引き取り、付けた画像の中身と一緒に返す。
// 読んだ後に、ほかのタブが引き取った・なくなったなら undefined
export async function takeOverDraft(
  draft: StoredDraft,
  owner: string,
): Promise<{ draft: StoredDraft; images: AttachedImage[] } | undefined> {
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
