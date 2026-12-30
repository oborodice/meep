import type { IDBPObjectStore, StoreNames } from "idb";
import { IMAGE_KINDS, type ImageKind, type MemoImage } from "../image";
import { connection, readImages, untilDone } from "./connection";
import { dropRemovedImages } from "./images";
import type { DraftCleanupStores } from "./outbox";
import { draftKey, draftKeys, fromStoredImage, type MeepDB, type StoredDraft } from "./schema";

// 書きかけに付けた画像の、中身も合わせたもの
export type DraftImage = MemoImage & Readonly<Record<ImageKind, Blob>>;

// 名前から、入れる形を型で引けないため、ここで形を決める(received.ts の getSeq と同じ)
async function getDraft<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
): Promise<StoredDraft | undefined> {
  return (await meta.get(draftKey(id))) as StoredDraft | undefined;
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
