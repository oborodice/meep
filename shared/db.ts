import { openDB, type DBSchema, type IDBPObjectStore } from "idb";
import type { Remote, RemoteCategory, RemoteMemo } from "./api";
import type { Category } from "./category";
import type { Memo } from "./memo";

// サーバーと同期するもの(ストアの名前と、入れる形)。どれも ID で見分け、同じ仕組みで送り・受け取る
type Synced = { memos: Memo; categories: Category };
export type SyncedStore = keyof Synced;

// 送信待ち。メモ・カテゴリごとに最新の1件だけ持つ(同じものを何度変えても上書きされて1件のまま)。
// store は、メモかカテゴリか(ID は UUID なので、メモとカテゴリで重ならない)。
// put は「これを今の内容にする」、delete は「これを消す」。
// 中身は持たず、送るときに store から最新の内容を読む。
// token は積むたびに変わる。送っている間に積み直されたかを見分け、新しい変更を消さないために使う。
// queuedAt は最初に積んだ時刻(ミリ秒)。送り終えるまで、積み直しても変えない(長く送れていないことに気付くため)
export type OutboxEntry = {
  id: string;
  store: SyncedStore;
  op: "put" | "delete";
  token: string;
  queuedAt: number;
};

interface JeepDB extends DBSchema {
  memos: {
    key: string;
    value: Memo;
  };
  categories: {
    key: string;
    value: Category;
  };
  outbox: {
    key: string;
    value: OutboxEntry;
  };
  // 同期の状態。サーバーからどの番号まで受け取ったかを、メモ・カテゴリごとに持つ(受け取る API が別のため)
  meta: {
    key: SeqKey;
    value: number;
  };
}

type SeqKey = `${SyncedStore}Seq`;

// 受け取った変更のうち、端末に反映したもの
export type AppliedChanges<T = Memo> = { saved: T[]; deleted: string[] };

// データの形を変えたら、バージョンを上げる。
// 開発中は、上げたら全部消して今の形で作り直す(手元のデータは消える)。
// 毎日使い始めて端末に大事なメモが乗るようになったら、この方式をやめて移し替えを書く
const DB_VERSION = 7;

const db = openDB<JeepDB>("jeep", DB_VERSION, {
  upgrade(db) {
    // 回しながら消すため、先に名前の一覧を写しておく
    for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name);
    db.createObjectStore("memos", { keyPath: "id" });
    db.createObjectStore("categories", { keyPath: "id" });
    db.createObjectStore("outbox", { keyPath: "id" });
    db.createObjectStore("meta");
  },
  // 新しい版がこのデータベースを開こうとしたら、こちらの接続を閉じて譲る。
  // 古いタブや Service Worker が開いたままだと、新しい版の作り直しが待たされるため。閉じた側は、次に開いたときに新しい版で動く
  blocking() {
    void db.then((db) => db.close());
  },
});

export async function getAllMemos(): Promise<Memo[]> {
  return (await db).getAll("memos");
}

export async function getMemo(id: string): Promise<Memo | undefined> {
  return (await db).get("memos", id);
}

export async function getAllCategories(): Promise<Category[]> {
  return (await db).getAll("categories");
}

export async function getCategory(id: string): Promise<Category | undefined> {
  return (await db).get("categories", id);
}

// サーバーからどの番号まで受け取ったか(メモ・カテゴリごと。まだなら 0)
export async function getSeq(store: SyncedStore): Promise<number> {
  return (await (await db).get("meta", `${store}Seq`)) ?? 0;
}

// サーバーから受け取ったメモの変更を反映し、受け取った番号を覚える(1つのトランザクション)。
// - 削除されたメモは消す。送信待ちに手元の編集があっても消す(削除を優先する)
// - 送信待ちにあるメモは上書きしない(まだ送っていない手元の変更を優先する。送れば後から届いた方として勝つ)
export function applyRemote(remote: RemoteMemo[], seq: number): Promise<AppliedChanges> {
  return applyRemoteTo("memos", remote, seq);
}

// カテゴリの変更を、メモと同じ決まりで反映する
export function applyRemoteCategories(
  remote: RemoteCategory[],
  seq: number,
): Promise<AppliedChanges<Category>> {
  return applyRemoteTo("categories", remote, seq);
}

async function applyRemoteTo<S extends SyncedStore>(
  storeName: S,
  remote: Remote<Synced[S]>[],
  seq: number,
): Promise<AppliedChanges<Synced[S]>> {
  const tx = (await db).transaction([storeName, "outbox", "meta"], "readwrite");
  const store = tx.objectStore(storeName);
  const outbox = tx.objectStore("outbox");
  const applied: AppliedChanges<Synced[S]> = { saved: [], deleted: [] };

  const write = async () => {
    for (const { deletedAt, ...rest } of remote) {
      // deletedAt を外した残りが、端末に入れる形
      const item = rest as unknown as Synced[S];
      if (deletedAt !== null) {
        await Promise.all([store.delete(item.id), outbox.delete(item.id)]);
        applied.deleted.push(item.id);
      } else if (!(await outbox.get(item.id))) {
        await store.put(item);
        applied.saved.push(item);
      }
    }
    await tx.objectStore("meta").put(seq, `${storeName}Seq`);
  };
  // 途中で失敗する(トランザクションが取り消される)と、書き込みも tx.done も失敗する。
  // 書き込みの失敗で先に抜けると tx.done の失敗を誰も受けず、処理されなかったエラーになるため、両方を一緒に待つ
  await Promise.all([write(), tx.done]);
  return applied;
}

export async function getOutbox(): Promise<OutboxEntry[]> {
  return (await db).getAll("outbox");
}

// 送り終えた送信待ちを消す。送っている間に同じものが積み直されていたら(token が違えば)消さない
export async function removeOutboxEntry(entry: OutboxEntry): Promise<void> {
  const tx = (await db).transaction("outbox", "readwrite");
  const current = await tx.store.get(entry.id);
  if (current?.token === entry.token) await tx.store.delete(entry.id);
  await tx.done;
}

// 送信待ちに積んだことを知らせる先(送る処理)。db.ts は通信を知らないため、外から登録してもらう
const queuedListeners: (() => void)[] = [];

export function onQueued(listener: () => void): void {
  queuedListeners.push(listener);
}

type Store<S extends SyncedStore> = IDBPObjectStore<JeepDB, (S | "outbox")[], S, "readwrite">;

// メモ・カテゴリへの書き込みと送信待ちへの積み込みを、1つのトランザクションで行う(片方だけ残らないように)。
// 保存は裏で行い、呼び出し側を待たせない。失敗はコンソールに出す
function writeWithOutbox<S extends SyncedStore>(
  storeName: S,
  id: string,
  op: OutboxEntry["op"],
  write: (store: Store<S>) => Promise<unknown>,
): void {
  const token = crypto.randomUUID();
  const now = Date.now();
  db.then((db) => {
    const tx = db.transaction([storeName, "outbox"], "readwrite");
    const outbox = tx.objectStore("outbox");
    return Promise.all([
      write(tx.objectStore(storeName)),
      // まだ送っていない前の変更があれば、その積んだ時刻を引き継ぐ
      outbox.get(id).then((current) =>
        outbox.put({
          id,
          store: storeName,
          op,
          token,
          queuedAt: current?.queuedAt ?? now,
        }),
      ),
      tx.done,
    ]);
  })
    .then(() => queuedListeners.forEach((listener) => listener()))
    .catch(console.error);
}

export function putMemo(memo: Memo): void {
  writeWithOutbox("memos", memo.id, "put", (memos) => memos.put(memo));
}

export function deleteMemo(id: string): void {
  writeWithOutbox("memos", id, "delete", (memos) => memos.delete(id));
}

export function putCategory(category: Category): void {
  writeWithOutbox("categories", category.id, "put", (categories) => categories.put(category));
}

export function deleteCategory(id: string): void {
  writeWithOutbox("categories", id, "delete", (categories) => categories.delete(id));
}
