// 端末の結合テストで使う、サーバの代わり。fetch を差し替え、送られたリクエストを覚えて、answer の返す応答で応える
import { vi } from "vitest";
import type { ChangesResponse } from "../api";

// 状態の番号だけを返せば、本文のない応答にする。本文が要るとき(受け取り等)は Response をそのまま返す。
// 通信の失敗は、answer の中で投げる。応えないサーバは、終わらない Promise を返す(本物の fetch と同じく、打ち切られたら失敗する)
type Answer = (url: string) => number | Response | Promise<number | Response>;

export function server(answer: Answer = () => 204) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const response = await Promise.race([answer(url), aborted(init?.signal)]);
    return typeof response === "number" ? new Response(null, { status: response }) : response;
  });
  vi.stubGlobal("fetch", fetch);
  // 送られた本文そのもの(画像等、JSON ではないものも)
  const rawBodies = () => fetch.mock.calls.map(([, init]) => init?.body);
  return {
    // 送られたリクエスト(メソッドと URL)
    requests: () => fetch.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${url}`),
    rawBodies,
    // 送られた本文(JSON を読んだもの)と、その形(Content-Type)
    bodies: () => rawBodies().map((body) => JSON.parse(String(body))),
    contentTypes: () =>
      fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get("content-type")),
  };
}

// 打ち切られたら、その理由で失敗する(打ち切られなければ終わらない)
function aborted(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason));
  });
}

// 受け取り(GET /api/app/changes)か。1ページごとに1回受け取るため、受け取ったページの数もこれで数える
export function isPull(url: string): boolean {
  return url.includes("/api/app/changes?");
}

// 受け取りに返す中身。省いたものは、変わったものがなく、番号は 0 で、続きもないとする
export function changes(page: Partial<ChangesResponse> = {}): Response {
  return Response.json({
    categories: [],
    categoriesSeq: 0,
    memos: [],
    memosSeq: 0,
    more: false,
    ...page,
  } satisfies ChangesResponse);
}

// 送るリクエストだけ(受け取りを除く)
export function sends(requests: string[]): string[] {
  return requests.filter((request) => !isPull(request));
}
