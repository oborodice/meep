// サーバの結合テストで、サインインした端末としてメモの API を呼ぶための補助。
// 使うファイルは、頭で beforeAll(signIn) を呼ぶ(signIn は api.ts)
import { expect } from "vitest";
import { MEMO_FIELDS, type MemoInput, type MemoField, type RemoteMemo } from "#shared/api";
import { callApi, newId } from "./api";
import { pullChanges } from "./changes";

// メモの API(/api/app/memos の下)を呼ぶ
export function callMemosApi(path: string, init: RequestInit = {}): Promise<Response> {
  return callApi(`/memos${path}`, init);
}

// 中身を PATCH し、応答を返す(受け付ける値を確かめるときは、これを直接使う)。
// changeToken を省くと、毎回新しい変更として送る。同じ値を渡すと、送り直しになる
export function patchRaw(id: string, body: object): Promise<Response> {
  return callMemosApi(`/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ changeToken: newId(), ...body }),
  });
}

// メモを送る。本文のほかは名前で渡す。省くと、書いた時刻は 1、直した時刻は書いた時刻と同じ、ゴミ箱には入っていない、未分類、画像なし。
// changed(変えた項目の名前)は、省くと全部(全部の項目を書き換える)
export async function save(
  id: string,
  body: string,
  {
    createdAt = 1,
    updatedAt = createdAt,
    trashedAt = null,
    categoryId = null,
    images = [],
    changed = [...MEMO_FIELDS],
  }: Partial<Omit<MemoInput, "body">> & { changed?: MemoField[] } = {},
): Promise<void> {
  const memo = { body, createdAt, updatedAt, trashedAt, categoryId, images, changed };
  expect((await patchRaw(id, memo)).status).toBe(200);
}

export async function remove(id: string): Promise<void> {
  const res = await callMemosApi(`/${id}`, { method: "DELETE" });
  expect(res.status).toBe(204);
}

// 受け取ったうち、メモの分だけを返す
export async function pull(since = 0): Promise<{ memos: RemoteMemo[]; seq: number }> {
  const { memos, memosSeq } = await pullChanges({ memosSince: since });
  return { memos, seq: memosSeq };
}

// 初めの1ページ(MEMOS_PER_PAGE 件)から、その ID のメモを返す(なければ undefined)。1つのファイルで、それより多く入れない
export async function find(id: string): Promise<RemoteMemo | undefined> {
  return (await pull()).memos.find((memo) => memo.id === id);
}

// メモの今の番号(次にメモを受け取るときの since)。find と同じく、メモが1ページに収まる前提
export async function memosSeq(): Promise<number> {
  return (await pull()).seq;
}
