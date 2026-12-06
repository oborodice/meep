import { openDB, type DBSchema, type IDBPObjectStore } from "idb";
import type { RemoteMemo } from "./api";
import type { Memo } from "./memo";

// 送信待ち。メモごとに最新の1件だけ持つ(同じメモを何度編集しても上書きされて1件のまま)。
// put は「このメモを今の内容にする」、delete は「このメモを消す」。
// 中身は持たず、送るときに memos から最新の内容を読む。
// token は積むたびに変わる。送っている間に積み直されたかを見分け、新しい変更を消さないために使う。
// queuedAt は最初に積んだ時刻(ミリ秒)。送り終えるまで、積み直しても変えない(長く送れていないことに気付くため)
export type OutboxEntry = { id: string; op: "put" | "delete"; token: string; queuedAt: number };

interface JeepDB extends DBSchema {
  memos: {
    key: string;
    value: Memo;
  };
  outbox: {
    key: string;
    value: OutboxEntry;
  };
  // 同期の状態。seq は、サーバーからどの番号まで受け取ったか
  meta: {
    key: "seq";
    value: number;
  };
}

// 受け取った変更のうち、端末に反映したもの
export type AppliedChanges = { saved: Memo[]; deleted: string[] };

// データの形を変えたら、バージョンを上げる。
// 開発中は、上げたら全部消して今の形で作り直す(手元のデータは消える)。
// 毎日使い始めて端末に大事なメモが乗るようになったら、この方式をやめて移し替えを書く
const DB_VERSION = 4;

const db = openDB<JeepDB>("jeep", DB_VERSION, {
  upgrade(db) {
    // 回しながら消すため、先に名前の一覧を写しておく
    for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name);
    db.createObjectStore("memos", { keyPath: "id" });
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

export async function getSeq(): Promise<number> {
  return (await (await db).get("meta", "seq")) ?? 0;
}

// サーバーから受け取った変更を反映し、受け取った番号を覚える(1つのトランザクション)。
// - 削除されたメモは消す。送信待ちに手元の編集があっても消す(削除を優先する)
// - 送信待ちにあるメモは上書きしない(まだ送っていない手元の変更を優先する。送れば後から届いた方として勝つ)
export async function applyRemote(remote: RemoteMemo[], seq: number): Promise<AppliedChanges> {
  const tx = (await db).transaction(["memos", "outbox", "meta"], "readwrite");
  const memos = tx.objectStore("memos");
  const outbox = tx.objectStore("outbox");
  const applied: AppliedChanges = { saved: [], deleted: [] };

  const write = async () => {
    for (const { deletedAt, ...memo } of remote) {
      if (deletedAt !== null) {
        await Promise.all([memos.delete(memo.id), outbox.delete(memo.id)]);
        applied.deleted.push(memo.id);
      } else if (!(await outbox.get(memo.id))) {
        await memos.put(memo);
        applied.saved.push(memo);
      }
    }
    await tx.objectStore("meta").put(seq, "seq");
  };
  // 途中で失敗する(トランザクションが取り消される)と、書き込みも tx.done も失敗する。
  // 書き込みの失敗で先に抜けると tx.done の失敗を誰も受けず、処理されなかったエラーになるため、両方を一緒に待つ
  await Promise.all([write(), tx.done]);
  return applied;
}

export async function getOutbox(): Promise<OutboxEntry[]> {
  return (await db).getAll("outbox");
}

// 送り終えた送信待ちを消す。送っている間に同じメモが積み直されていたら(token が違えば)消さない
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

type MemosStore = IDBPObjectStore<JeepDB, ["memos", "outbox"], "memos", "readwrite">;

// メモへの書き込みと送信待ちへの積み込みを、1つのトランザクションで行う(片方だけ残らないように)。
// 保存は裏で行い、呼び出し側を待たせない。失敗はコンソールに出す
function writeWithOutbox(
  id: string,
  op: OutboxEntry["op"],
  write: (memos: MemosStore) => Promise<unknown>,
): void {
  const token = crypto.randomUUID();
  const now = Date.now();
  db.then((db) => {
    const tx = db.transaction(["memos", "outbox"], "readwrite");
    const outbox = tx.objectStore("outbox");
    return Promise.all([
      write(tx.objectStore("memos")),
      // まだ送っていない前の変更があれば、その積んだ時刻を引き継ぐ
      outbox
        .get(id)
        .then((current) => outbox.put({ id, op, token, queuedAt: current?.queuedAt ?? now })),
      tx.done,
    ]);
  })
    .then(() => queuedListeners.forEach((listener) => listener()))
    .catch(console.error);
}

export function putMemo(memo: Memo): void {
  writeWithOutbox(memo.id, "put", (memos) => memos.put(memo));
}

export function deleteMemo(id: string): void {
  writeWithOutbox(id, "delete", (memos) => memos.delete(id));
}
