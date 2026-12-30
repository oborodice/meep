import type { StoreNames } from "idb";
import { IMAGE_KINDS, type ImageKind, type MemoImage } from "../image";
import { connection, readImages, untilDone } from "./connection";
import { hasImage, queueImage, writeWithOutbox, type ImageStores } from "./outbox";
import { fromStoredImage, toStoredImage, type MeepDB, type StoredImage } from "./schema";

// 付けた画像(書きかけ・メモに持たせる形)に、中身も合わせたもの
export type AttachedImage = MemoImage & Readonly<Record<ImageKind, Blob>>;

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

// メモ・書きかけに付いていた画像(before)のうち、次に付ける画像(next)にないものを、端末から消す(大きい画像とサムネイルの両方)。
// まだ送っていなければ、送信待ちからも外す(どのメモにも付いていない画像を、サーバに送らないように)。
// 1枚の画像は1つのメモ・書きかけにしか付かないため、ほかを調べずに消してよい。
// 書き込みと同じトランザクションの中で呼ぶ(メモと画像の片方だけ変わらないように)
export async function dropRemovedImages<T extends StoreNames<MeepDB>[]>(
  { images, outbox }: ImageStores<T>,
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

// 付けた画像(stored。readImages で読んだもの)を、メモと同じトランザクションの中で残し、送信待ちに積む。
// もう端末にある画像は、putImage と同じく、書かず、積まない
export async function addImages<T extends StoreNames<MeepDB>[]>(
  { images, outbox }: ImageStores<T>,
  stored: readonly StoredImage[],
): Promise<void> {
  const added = new Set<string>();
  for (const { id } of stored) if (!(await hasImage(images, id))) added.add(id);
  await Promise.all([
    ...stored.filter(({ id }) => added.has(id)).map((image) => images.put(image)),
    ...[...added].map((id) => queueImage(outbox, id)),
  ]);
}

// 付けた画像(縮めた大きい画像とサムネイル)1枚だけを端末に残し、送信待ちに積む(メモと一緒に書けなかったとき)。
// もう端末にあれば(書きかけと一緒に保存した画像)、書かず、積まない(メモを書くときに積む。drafts.ts の dropDraft)。
// 画像は作った後に変えないため、中身は比べない。
// 返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export async function putImage(
  id: string,
  images: Readonly<Record<ImageKind, Blob>>,
): Promise<boolean> {
  const stored = readImages([{ id, ...images }]);
  const written = await writeWithOutbox(
    "images",
    id,
    async (store) => {
      if (await hasImage(store, id)) return false;
      await Promise.all((await stored).map((image) => store.put(image)));
      return true;
    },
    (added) => (added ? { store: "images", op: "put" } : undefined),
  );
  return written !== undefined;
}
