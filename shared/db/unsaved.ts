import type { IDBPObjectStore, StoreNames } from "idb";
import { isEmptyMemo } from "../memo";
import { connection, currentDb, isClosed } from "./connection";
import { mergeChange, writeWithOutbox, type WriteStores } from "./outbox";
import { hasReceivedIn } from "./received";
import { unsavedKey, unsavedKeys, type MeepDB, type SyncedStore, type Unsaved } from "./schema";

export function dropUnsaved<T extends StoreNames<MeepDB>[]>(
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
): Promise<void> {
  return meta.delete(unsavedKey(id));
}

// 打った文字を、読まずに書き、すぐ締め切る(commit)。画面がなくなる直前に始めても残るように。
// ふつうの保存は、先に今の行を読むため、その返事を待つ間に画面がなくなると残らない。読まずに行ごと書くと、
// ほかで消した・戻した・直したメモを、このタブの古い行で上書きしてしまうため、文字だけを別に置き、画面がなくなった後か、次に開いたときに今の行に重ねる(takeUpUnsaved)。
// いつ消すかの決まりは、docs/ARCHITECTURE.md の Client data and sync(受け取った行の本文が同じままなら、変えていないため残す)。
// 同じ画面の meta のトランザクションが先に動いていると、待つ間に画面がなくなり、残らない。そのため、保存を始めるより前に呼ぶ。
// Chromium では、30秒より長く何も書いていないと、空き容量を調べ直す間に画面がなくなり、残らないことが多い(2026-12-28 に、35秒空けて
// 読み込み直すと、残ったのは14回中2回。25秒なら14回とも残った)。そのため、離れるときだけでなく、打つたびにも書いておく
export function keepUnsaved(unsaved: Unsaved): void {
  // 譲った後は、書けないのが当たり前のため、失敗を出さない
  if (isClosed()) return;
  // connection() と違い、画像を読み終えるのは待たない(待つ間に画面がなくなるため。先に頼んだ保存が後から動いて
  // これを消しても、画面があれば、続きは次の保存が書く)
  void currentDb()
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

// 画面がなくなって残った文字を、今の行に重ねて保存し、送信待ちに積む。行がもうなければ捨てる(受け取り終えるまでは、これから届くかもしれないため、残す)。返すのは、行が変わったものの ID。
// typedAfter より後に打ったものだけにする(省くと全部)。except は、重ねずに残すものの ID。
// 空にして離れたメモ(leftEmpty)は、removesEmpty なら、今も空で、送っていない変更もなければ消す(消したものの ID も返す)。離れた後にほかで変わっていれば、消さずに印を捨て、ほかは印を残す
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
        memos,
        meta,
        id,
        async (unsaved) => {
          const memo = await memos.get(id);
          if (!memo) return undefined;
          const { text = memo.body, updatedAt, leftEmpty } = unsaved;
          // 離れた後に、ほかで書いて、また空にしたメモは消さない(そこで書き直している途中かもしれないため)。
          // 空にしたことをまだ重ねていない行は、離れる前のもの(時刻が後でも、時計の進んだ端末で書いただけ)
          const changedLater = memo.body === text && memo.updatedAt > updatedAt;
          const stillEmpty = leftEmpty && !changedLater && isEmptyMemo(text, memo.images.length);
          if (stillEmpty) {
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
          // 印を残したら、行も印と同じ時刻にする(時計の進んだ端末で書いた行でも。違うと、次に読んだときに、離れた後に変わったかを見分けられない)
          const editedAt = stillEmpty ? updatedAt : Math.max(memo.updatedAt, updatedAt);
          await memos.put({ ...memo, body: text, updatedAt: editedAt });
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
        categories,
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

// 残った文字を読み、行に重ね(write)、消す。もうなければ(ほかのタブが先に重ねた等)、何もしない。
// 行(rows)がなく、受け取り終えてもいなければ、消さずに残す
async function takeUpText<S extends SyncedStore, R, T extends StoreNames<MeepDB>[]>(
  rows: IDBPObjectStore<MeepDB, T, S, "readwrite">,
  meta: IDBPObjectStore<MeepDB, T, "meta", "readwrite">,
  id: string,
  write: (unsaved: Extract<Unsaved, { store: S }>) => Promise<R>,
): Promise<R | undefined> {
  // 名前から、入れる形を型で引けないため(drafts.ts の getDraft と同じ)
  const unsaved = (await meta.get(unsavedKey(id))) as Extract<Unsaved, { store: S }> | undefined;
  if (!unsaved) return undefined;
  if (!(await rows.getKey(id)) && !(await hasReceivedIn(meta, unsaved.store))) return undefined;
  await dropUnsaved(meta, id);
  return write(unsaved);
}
