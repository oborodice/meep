// 端末の結合テストで使う、サーバの代わり。fetch を差し替え、送られたリクエストを覚えて、answer の返す応答で応える
import { vi } from "vitest";

// 状態の番号だけを返せば、本文のない応答にする。本文が要るとき(受け取り等)は Response をそのまま返す。
// 通信の失敗は、answer の中で投げる
type Answer = (url: string) => number | Response | Promise<number | Response>;

export function server(answer: Answer = () => 204) {
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    const response = await answer(url);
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

// 受け取り(GET /api/app/memos?since=・GET /api/app/categories?since=)か。送る(PATCH・PUT・DELETE)の URL には付かない
export function isPull(url: string): boolean {
  return url.includes("?since=");
}

// メモの受け取りか。1回の受け取りで、カテゴリ・メモの順に1回ずつ受け取るため、受け取った回数はこれで数える
export function isMemoPull(url: string): boolean {
  return url.includes("/api/app/memos?since=");
}

// 送るリクエストだけ(受け取りを除く)
export function sends(requests: string[]): string[] {
  return requests.filter((request) => !isPull(request));
}
