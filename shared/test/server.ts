// 端末の結合テストで使う、サーバーの代わり。fetch を差し替え、送られたリクエストを覚えて、answer の返す応答で応える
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
