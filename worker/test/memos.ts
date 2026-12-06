// サーバーの結合テストで、ログインした端末としてメモの API を呼ぶための補助。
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

export function api(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test/api/memos${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...init.headers },
  });
}

// 送った中身をそのまま PUT し、応答を返す(受け付ける値を確かめるときは、これを直接使う)
export function putRaw(id: string, body: unknown): Promise<Response> {
  return api(`/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

// 時刻は名前で渡す。省くと、書いた時刻は 1、直した時刻は書いた時刻と同じ、ゴミ箱には入っていない
export async function put(
  id: string,
  body: string,
  { createdAt = 1, updatedAt = createdAt, trashedAt = null }: Partial<Omit<MemoInput, "body">> = {},
): Promise<void> {
  expect((await putRaw(id, { body, createdAt, updatedAt, trashedAt })).status).toBe(204);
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

// 今の番号(次に受け取るときの since)
export async function latestSeq(): Promise<number> {
  return (await pull()).seq;
}

// テストのファイルごとに D1 は分けられるが、ファイルの中のテスト同士は同じ D1 を使う。
// そのため、どのテストも新しい ID を使い、受け取った中から自分の ID だけを見る
export function newId(): string {
  return crypto.randomUUID();
}
