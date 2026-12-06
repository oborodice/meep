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

// 端末のメモ
export function memo(id: string, body = id): Memo {
  return { id, body, createdAt: 1, updatedAt: 1 };
}

// サーバーから受け取るメモ
export function remote(id: string, body = id): RemoteMemo {
  return { ...memo(id, body), deletedAt: null };
}

// サーバーから受け取る、削除の知らせ
export function deleted(id: string): RemoteMemo {
  return { ...memo(id), deletedAt: 5 };
}

// 送信待ちの形(印は積むたびに変わり、時刻は積んだときで決まるため、何でもよい)
export function entry(id: string, op: OutboxEntry["op"]) {
  return { id, op, token: expect.any(String), queuedAt: expect.any(Number) };
}

// putMemo・deleteMemo は保存の終わりを待たずに戻るため、送る処理への知らせ(onQueued)を受けるまで待つ
const listeners: (() => void)[] = [];
onQueued(() => listeners.shift()?.());
function queued(): Promise<void> {
  return new Promise((resolve) => listeners.push(resolve));
}

export async function save(m: Memo): Promise<void> {
  const done = queued();
  putMemo(m);
  await done;
}

export async function remove(id: string): Promise<void> {
  const done = queued();
  deleteMemo(id);
  await done;
}

// 保存して、送り終えた状態にする(送信待ちのない、手元のメモ)
export async function saveSent(m: Memo): Promise<void> {
  await save(m);
  const [sent] = await getOutbox();
  await removeOutboxEntry(sent);
}

// 次の書き込みの後で失敗させる。容量の不足等で失敗したときと同じく、書き込みを送った後に、トランザクションごと取り消す。
// (IndexedDB に保存できない値を渡す方法は使わない。その場で例外になるだけで、トランザクションは取り消されないため)
export function failNextWrite(): void {
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(function (
    this: IDBObjectStore,
    ...args
  ) {
    const request = put.apply(this, args);
    request.addEventListener("success", () => this.transaction.abort());
    return request;
  });
}
