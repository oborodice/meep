// サーバの結合テストで、サインインした端末としてカテゴリの API を呼ぶための補助。
// 使うファイルは、頭で beforeAll(signIn) を呼ぶ(signIn は api.ts)
import { expect } from "vitest";
import type { CategoryInput, RemoteCategory } from "#shared/api";
import { callApi, newId } from "./api";
import { pullChanges } from "./changes";

// 中身を PUT し、応答を返す。changeToken を省くと、毎回新しい変更として送る。同じ値を渡すと、送り直しになる
export function putRaw(id: string, body: object): Promise<Response> {
  return callApi(`/categories/${id}`, {
    method: "PUT",
    body: JSON.stringify({ changeToken: newId(), ...body }),
  });
}

// 名前のほかは名前で渡す。省くと、並び順は 0、作った・変えた時刻は 1
export async function put(
  id: string,
  name: string,
  {
    position = 0,
    createdAt = 1,
    updatedAt = createdAt,
  }: Partial<Omit<CategoryInput, "name" | "changeToken">> = {},
): Promise<void> {
  const category = { name, position, createdAt, updatedAt };
  expect((await putRaw(id, category)).status).toBe(204);
}

export async function remove(id: string): Promise<void> {
  expect((await callApi(`/categories/${id}`, { method: "DELETE" })).status).toBe(204);
}

// 受け取ったうち、カテゴリの分だけを返す
export async function pull(since = 0): Promise<{ categories: RemoteCategory[]; seq: number }> {
  const { categories, categoriesSeq } = await pullChanges({ categoriesSince: since });
  return { categories, seq: categoriesSeq };
}

export async function find(id: string): Promise<RemoteCategory | undefined> {
  return (await pull()).categories.find((category) => category.id === id);
}

export async function categoriesSeq(): Promise<number> {
  return (await pull()).seq;
}
