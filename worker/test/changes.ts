// サーバの結合テストで、サインインした端末として変更を受け取るための補助。
// 使うファイルは、頭で beforeAll(signIn) を呼ぶ(signIn は api.ts)
import { expect } from "vitest";
import type { ChangesResponse } from "#shared/api";
import { callApi } from "./api";

// どの番号より後を受け取るか。省いたものは、初めから
type ChangesQuery = { categoriesSince?: number; memosSince?: number };

export function callChangesApi(since: ChangesQuery = {}): Promise<Response> {
  const query = new URLSearchParams(
    Object.entries(since).map(([name, value]) => [name, String(value)]),
  );
  return callApi(`/changes?${query}`);
}

export async function pullChanges(since?: ChangesQuery): Promise<ChangesResponse> {
  const res = await callChangesApi(since);
  expect(res.status).toBe(200);
  return res.json();
}
