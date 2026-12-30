import type { IDBPObjectStore, StoreNames } from "idb";
import type { Remote, RemoteCategory, RemoteMemo } from "../api";
import type { Category } from "../category";
import type { MemoImage } from "../image";
import type { Memo } from "../memo";
import { connection, untilDone } from "./connection";
import { dropRemovedImages } from "./images";
import {
  unsavedKey,
  unsavedKeys,
  type MeepDB,
  type Synced,
  type SyncedStore,
  type Unsaved,
} from "./schema";
import { dropUnsaved, isKeptTooLong } from "./unsaved";

// 受け取った変更のうち、端末に反映したもの
export type AppliedChanges<T = Memo> = { saved: T[]; deleted: string[] };

// サーバからどの番号まで受け取ったか(メモ・カテゴリごと。まだなら 0)
export async function getSeq(store: SyncedStore): Promise<number> {
  // 名前から、入れる形を型で引けないため
  return ((await (await connection()).get("meta", `${store}Seq`)) as number | undefined) ?? 0;
}

// サーバから一度でも、続きがなくなるまで受け取ったか。受け取ると、変更がなくても番号を覚えるため、番号が 0 のまま(何も作っていないアカウント)でも分かる
export async function hasReceived(store: SyncedStore): Promise<boolean> {
  return hasReceivedIn((await connection()).transaction("meta").store, store);
}

// 書き込みと同じトランザクションの中で確かめるときに使う
export async function hasReceivedIn<T extends StoreNames<MeepDB>[], M extends IDBTransactionMode>(
  meta: IDBPObjectStore<MeepDB, T, "meta", M>,
  store: SyncedStore,
): Promise<boolean> {
  const [seq, more] = await Promise.all([meta.get(`${store}Seq`), meta.get(`${store}More`)]);
  return seq !== undefined && more === undefined;
}

// 端末に行がないのを、消されたためと見てよいか(サーバから受け取り終えているか)を確かめ、まだなら投げる。書き込みと同じトランザクションの中で呼ぶ。
// 開いている間にデータベースを消されて開き直した後は、受け取り直すまで、消していない行もない。
// 消されたと見ると、直した内容を捨ててしまうため、書き込みを失敗させ、受け取った後に書き直させる
export async function assertReceived<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  store: SyncedStore,
): Promise<void> {
  if (!(await hasReceivedIn(meta, store))) throw new Error(`The ${store} are not received yet`);
}

// サーバから受け取ったメモの変更を反映し、受け取った番号を覚える(1つのトランザクション)。
// - 削除されたメモは消す。送信待ちに手元の編集があっても消す(削除を優先する)。付いていた画像も端末から消す
// - 送信待ちにあるメモは上書きしない(まだ送っていない手元の変更を優先する。送れば、変えた項目は後から届いた方として勝つ)
// - 上書きしたメモから外れた画像(ほかの端末で外した)は、端末から消す
// - 違う本文を受け取ったメモの Unsaved は、本文を送信待ちにしていなければ消す(keepUnsaved)。端末に行がなければ、受け取った方が新しいときに消す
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
      // 行がなければ(データベースを消された後)、違う本文かが分からないため、残した後に変わったものなら消す
      const kept = (await meta.get(unsavedKey(next.id))) as Unsaved;
      // ほかの端末でゴミ箱に入れたメモの、長すぎる本文も捨てる(この端末で入れたときと同じ。putMemo)
      const discarded = isKeptTooLong(kept) && (next as Memo).trashedAt !== null;
      const isOld = current
        ? discarded || textOf(storeName, current) !== textOf(storeName, next)
        : kept.updatedAt < next.updatedAt;
      if (isOld) await dropUnsaved(meta, next.id);
    };
    const applyRow = async ({ deletedAt, ...rest }: Remote<Synced[S]>) => {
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
        return;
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
    };
    // 1ページに同じ ID は2度なく、1枚の画像は1つのメモにしか付かないため、行の順は問わない。
    // 前の行の返事を待たずに、どの行も始める。この間、ほかの書き込みは全て待ち、画面がなくなると、待っていたものは残らない。
    // 1行ずつ待つと、1ページ(500件)に、CPU を遅くしてスマホに合わせた Chromium で約1.7秒かかり、並べると約0.2秒で済んだ(2026-12-30)
    await Promise.all(remote.map(applyRow));
    // 印は、初めての受け取りの途中だけに付ける(一度でも受け取り終えた端末は、後の受け取りが途中で切れても、受け取ったことがあるまま)
    if (!more) await meta.delete(`${storeName}More`);
    else if ((await meta.get(`${storeName}Seq`)) === undefined)
      await meta.put(1, `${storeName}More`);
    await meta.put(seq, `${storeName}Seq`);
  };
  await untilDone(tx, write);
  return applied;
}

// Unsaved に入れる文字
function textOf<S extends SyncedStore>(store: S, row: Synced[S]): string {
  return store === "memos" ? (row as Memo).body : (row as Category).name;
}
