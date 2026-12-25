import { expect, it, vi } from "vitest";
import { signedInHeaders } from "./signed-in-headers.ts";

const URL = "http://localhost:4600";

it("手元のパスフレーズでサインインし、版の名前と、もらった Cookie の名前と値だけを返す", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    const headers = { "set-cookie": "meep_token=abc; Path=/api/app; HttpOnly" };
    return new Response(null, { status: 204, headers });
  });
  vi.stubGlobal("fetch", fetch);
  expect(await signedInHeaders(URL)).toEqual({ "x-meep-build": "a", cookie: "meep_token=abc" });
  const [url, init] = fetch.mock.calls[0]!;
  const sent = new Request(url, init);
  expect([sent.method, sent.url]).toEqual(["POST", `${URL}/api/app/auth/sign-in`]);
  expect(await sent.json()).toEqual({ passphrase: "local" });
  expect(sent.headers.get("x-meep-build")).toBe("a");
  expect(sent.headers.get("content-type")).toBe("application/json");
});

it("断られたら、番号と、待つ秒数の入った理由で投げる", async () => {
  const headers = { "retry-after": "840" };
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 429, headers }));
  await expect(signedInHeaders(URL)).rejects.toThrow(/^Not signed in: 429\. .* wait 840 seconds/);
});
