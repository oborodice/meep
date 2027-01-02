// 端末の結合テストで、メモと送信待ちを用意する・確かめるための補助
import { expect, vi } from "vitest";
import type { RemoteMemo } from "../api";
import {
  deleteMemo,
  getMemosByIds,
  getOutbox,
  putMemo,
  removeOutboxEntry,
  type OutboxEntry,
} from "../db";
import type { Memo } from "../memo";
import { memo } from "./memo";
import { UUID } from "./uuid";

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

// 送信待ちの形(印は積むたびに変わるため、UUID ならよい。時刻は積んだときで決まるため、何でもよい)。省くとメモの送信待ち。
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
    token: expect.stringMatching(UUID),
    queuedAt: expect.any(Number),
    ...(op === "patch" && { changed: expect.any(Array) }),
  };
}

// 端末の、その ID のメモ。なければ undefined
export async function getMemo(id: string): Promise<Memo | undefined> {
  const [found] = await getMemosByIds([id]);
  return found;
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

// 送信待ちを、全て送り終えた状態にする
export async function markAllSent(): Promise<void> {
  await Promise.all((await getOutbox()).map(removeOutboxEntry));
}

type Write = "put" | "delete" | "clear";
const originals = {
  put: IDBObjectStore.prototype.put,
  delete: IDBObjectStore.prototype.delete,
  clear: IDBObjectStore.prototype.clear,
};

// 書き込み(kind)を送った後に、トランザクションごと取り消すもの
function abortAfter(kind: Write) {
  return function (this: IDBObjectStore, ...args: unknown[]) {
    const request: IDBRequest = Reflect.apply(originals[kind], this, args);
    // 書いてすぐ締め切る書き込みも、取り消せるように(締め切った後は、abort が投げる。本物の失敗は、締め切った後でも起きる)
    this.transaction.commit = () => {};
    request.addEventListener("success", () => this.transaction.abort());
    return request;
  };
}

function failAll(kind: Write): () => void {
  const spy = vi.spyOn(IDBObjectStore.prototype, kind).mockImplementation(abortAfter(kind));
  return () => spy.mockRestore();
}

// 保存の前に打った文字だけを残す書き込み(keepUnsaved)か。失敗させたい保存とは別のため、failNextWrite は見送る
const keepsUnsaved = (args: unknown[]) => String(args[1]).startsWith("unsaved:");

// 次の書き込みの後で失敗させる。容量の不足等で失敗したときと同じく、書き込みを送った後に、トランザクションごと取り消す。
// (IndexedDB に保存できない値を渡す方法は使わない。その場で例外になるだけで、トランザクションは取り消されないため)
export function failNextWrite(): void {
  const spy = vi.spyOn(IDBObjectStore.prototype, "put");
  spy.mockImplementation(function (this: IDBObjectStore, ...args) {
    if (keepsUnsaved(args)) return Reflect.apply(originals.put, this, args);
    spy.mockRestore();
    return Reflect.apply(abortAfter("put"), this, args);
  });
}

// 書き込みを、戻すまで全て失敗させる(容量の不足が続くとき)。返す関数を呼ぶと、また書けるようにする(空きを作ったとき)
export const failWrites = () => failAll("put");

// fails が選ぶ書き込みだけを失敗させる。返す関数を呼ぶと、また書けるようにする
function failPuts(fails: (value: unknown) => boolean): () => void {
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    return Reflect.apply(fails(args[0]) ? abortAfter("put") : originals.put, this, args);
  });
  return () => spy.mockRestore();
}

const isImageOf = (value: unknown, ids: readonly string[]) =>
  typeof value === "object" && value !== null && "kind" in value && "id" in value
    ? ids.includes(String(value.id))
    : false;

// 画像(ids)の書き込みを、全て失敗させる(メモと一緒に書くときも、1枚だけで書くときも)。容量の不足で、その画像だけが入らないとき。
// 返す関数を呼ぶと、また書けるようにする(空きを作ったとき)
export const failImageWrites = (...ids: string[]) => failPuts((value) => isImageOf(value, ids));

// 画像(id)を、1度は書けて、その後は書けないようにする(重なった保存の、先の方だけが書けたとき)。
// 返す関数は、失敗させた書き込みがあるかを答える
export function failImageWritesAfterFirst(id: string): () => boolean {
  let puts = 0;
  // 1度に、大きい画像とサムネイルの2つを書く
  const fails = () => puts > 2;
  failPuts((value) => {
    if (!isImageOf(value, [id])) return false;
    puts += 1;
    return fails();
  });
  return fails;
}

// メモの保存と受け取りだけを、全て失敗させる(カテゴリと、打った文字だけを残す書き込み(keepUnsaved)は書ける)。
// 保存が終わる前に画面がなくなったときの代わりにも使う
export function failMemoWrites(): void {
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    const fails = this.transaction.objectStoreNames.contains("memos");
    return Reflect.apply(fails ? abortAfter("put") : originals.put, this, args);
  });
}

// 端末からの削除を、戻すまで全て失敗させる
export const failDeletes = () => failAll("delete");

// ストアを空にすることを、戻すまで全て失敗させる
export const failClears = () => failAll("clear");
