// 端末の結合テストで、メモと送信待ちを用意する・確かめるための補助
import { expect, vi } from "vitest";
import type { RemoteMemo } from "../api";
import {
  deleteMemo,
  getOutbox,
  onQueued,
  putMemo,
  removeOutboxEntry,
  type OutboxEntry,
} from "../db";
import type { Memo } from "../memo";
import { memo } from "./memo";

// 端末のメモ(作り方は ./memo。ここからも読み込めるようにする)
export { memo };

// サーバから受け取るメモ
export function remoteMemo(id: string, body = id): RemoteMemo {
  return { ...memo(id, body), deletedAt: null };
}

// サーバから受け取る、削除の知らせ
export function deletedMemo(id: string): RemoteMemo {
  return { ...memo(id), deletedAt: 5 };
}

// 送信待ちの形(印は積むたびに変わり、時刻は積んだときで決まるため、何でもよい)。省くとメモの送信待ち。
// メモの patch の変えた項目も、何でもよい(確かめるテストは、changed を自分で確かめる)
// 送信待ちで何をするかは、置き場所に合うものだけを渡せる(メモに put を渡す等の間違いを、型チェックで見つける)
export function entry(id: string, op: "patch" | "delete"): object;
export function entry(id: string, op: "put", store: "categories" | "images"): object;
export function entry(id: string, op: "delete", store: "categories"): object;
export function entry(id: string, op: OutboxEntry["op"], store: OutboxEntry["store"] = "memos") {
  return {
    id,
    store,
    op,
    token: expect.any(String),
    queuedAt: expect.any(Number),
    ...(op === "patch" && { changed: expect.any(Array) }),
  };
}

// putImage は保存の終わりを待たずに戻るため、送る処理への知らせ(onQueued)を受けるまで待つ
const listeners: (() => void)[] = [];
onQueued(() => listeners.shift()?.());
export function queued(): Promise<void> {
  return new Promise((resolve) => listeners.push(resolve));
}

export async function saveMemo(m: Memo): Promise<void> {
  await putMemo(m);
}

export async function removeMemo(id: string): Promise<void> {
  await deleteMemo(id);
}

// 保存して、送り終えた状態にする(送信待ちのない、手元のメモ)
export async function saveMemoSent(m: Memo): Promise<void> {
  await saveMemo(m);
  const [sent] = await getOutbox();
  await removeOutboxEntry(sent);
}

// 次の書き込みの後で失敗させる。容量の不足等で失敗したときと同じく、書き込みを送った後に、トランザクションごと取り消す。
// (IndexedDB に保存できない値を渡す方法は使わない。その場で例外になるだけで、トランザクションは取り消されないため)
export function failNextWrite(): void {
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(abortAfterPut);
}

// 書き込みを、戻すまで全て失敗させる(容量の不足が続くとき)。返す関数を呼ぶと、また書けるようにする(空きを作ったとき)
export function failWrites(): () => void {
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(abortAfterPut);
  return () => spy.mockRestore();
}

const put = IDBObjectStore.prototype.put;
function abortAfterPut(this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
  const request = put.apply(this, args);
  request.addEventListener("success", () => this.transaction.abort());
  return request;
}
