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

// サインインを status で断るサーバに頼んだときの、投げたエラーの言葉
async function refusedWith(status: number, headers = {}): Promise<string> {
  vi.stubGlobal("fetch", async () => new Response("{}", { status, headers }));
  return signedInHeaders(URL).then(
    () => "signed in",
    (error: Error) => error.message,
  );
}

it("パスフレーズが違うと断られたら、.dev.vars のない worktree で動かすように言う", async () => {
  const message = await refusedWith(401);
  expect(message).toMatch(/^Not signed in: 401\. A \.dev\.vars /);
  expect(message).toContain("in a worktree without that file");
});

it("ビルドの名前が違うと断られたら、用意し直すコマンドを言う", async () => {
  const message = await refusedWith(409);
  expect(message).toMatch(/^Not signed in: 409\. The build in this checkout isn't named a: /);
  expect(message).toMatch(/prepare\.ts$/);
});

it("失敗が続いて断られたら、.dev.vars のない worktree、待つ秒数、いらないときだけ手元のデータを消すコマンドの順に言う", async () => {
  const message = await refusedWith(429, { "retry-after": "840" });
  expect(message).toMatch(/^Not signed in: 429\. Too many wrong passphrases /);
  expect(message).toMatch(
    /worktree without that file.*wait 840 seconds.*if nobody needs that data, stop every server on it and delete it for good .*prepare\.ts --empty$/,
  );
});

it("ほかの番号で断られたら、番号だけを言う", async () => {
  expect(await refusedWith(500)).toBe("Not signed in: 500");
});
