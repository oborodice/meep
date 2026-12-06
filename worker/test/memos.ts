// サーバーの結合テストで、ログインした端末としてメモの API を呼ぶための補助と、API を呼ぶ共通の入り口(callApi)。
// 使うファイルは、頭で beforeAll(logIn) を呼ぶ
import { exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { MemoInput, MemosResponse, RemoteMemo } from "#shared/api";
import { loginCookie } from "./login";

let cookie = "";

// ログインして、端末トークンの Cookie を覚える(以後の呼び出しは、どれもログインした端末から)
export async function logIn(): Promise<void> {
  cookie = await loginCookie();
}

// ログインした端末として、/api の下を呼ぶ(path は /api より後。例: /categories)
export function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...init.headers },
  });
}

// メモの API(/api/memos の下)を呼ぶ
export function api(path: string, init: RequestInit = {}): Promise<Response> {
  return callApi(`/memos${path}`, init);
}

// 送った中身をそのまま PUT し、応答を返す(受け付ける値を確かめるときは、これを直接使う)
export function putRaw(id: string, body: unknown): Promise<Response> {
  return api(`/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

// 本文のほかは名前で渡す。省くと、書いた時刻は 1、直した時刻は書いた時刻と同じ、ゴミ箱には入っていない、未分類
export async function put(
  id: string,
  body: string,
  {
    createdAt = 1,
    updatedAt = createdAt,
    trashedAt = null,
    categoryId = null,
  }: Partial<Omit<MemoInput, "body">> = {},
): Promise<void> {
  const memo: MemoInput = { body, createdAt, updatedAt, trashedAt, categoryId };
  expect((await putRaw(id, memo)).status).toBe(204);
}

export async function remove(id: string): Promise<void> {
  const res = await api(`/${id}`, { method: "DELETE" });
  expect(res.status).toBe(204);
}

export async function pull(since?: number): Promise<MemosResponse> {
  const res = await api(since === undefined ? "" : `?since=${since}`);
  expect(res.status).toBe(200);
  return res.json();
}

// 全件を受け取り、その ID のメモを返す(なければ undefined)
export async function find(id: string): Promise<RemoteMemo | undefined> {
  return (await pull()).memos.find((memo) => memo.id === id);
}

// メモの今の番号(次にメモを受け取るときの since)
export async function memosSeq(): Promise<number> {
  return (await pull()).seq;
}

// テストのファイルごとに D1 は分けられるが、ファイルの中のテスト同士は同じ D1 を使う。
// そのため、どのテストも新しい ID を使い、受け取った中から自分の ID だけを見る
export function newId(): string {
  return crypto.randomUUID();
}
