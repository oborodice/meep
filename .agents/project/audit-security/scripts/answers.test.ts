import { expect, it, vi } from "vitest";
import { answers } from "./answers.ts";

const URL = "http://localhost:4600";
const COOKIE = "meep_token=abc";

// サインインと、画像を置くことに、この番号で答える。頼まれたものを順に覚える
function serve(signIn: number, image: number): Request[] {
  const asked: Request[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(new Request(url, init));
    if (init.method === "PUT") return new Response(null, { status: image });
    const headers = signIn === 204 ? { "set-cookie": `${COOKIE}; HttpOnly` } : undefined;
    return new Response(null, { status: signIn, headers });
  });
  return asked;
}

it("サインインし、その端末として画像を1枚置いてから、頼む答えを返す", async () => {
  const asked = serve(204, 204);
  const list = await answers(URL);
  const [signIn, put] = asked;
  expect(signIn!.url).toBe(`${URL}/api/app/auth/sign-in`);
  expect([signIn!.method, signIn!.headers.get("content-type")]).toEqual([
    "POST",
    "application/json",
  ]);
  expect(await signIn!.json()).toEqual({ passphrase: "local" });
  expect(signIn!.headers.get("x-meep-build")).toBe("a");
  expect(put!.headers.get("content-type")).toBe("image/webp");
  expect(await put!.text()).toBe("RIFF    WEBP");
  expect(put!.headers.get("cookie")).toBe(COOKIE);
  const image = new globalThis.URL(put!.url).pathname;
  expect(list.map(({ path, note = "", headers }) => [path, note, headers ?? {}])).toEqual([
    ["/api/health", "", {}],
    ["/api/nothing", "", {}],
    ["/api/app/changes", "no build named", {}],
    ["/api/app/changes", "not signed in", { "x-meep-build": "a" }],
    ["/api/app/changes", "signed in", { "x-meep-build": "a", cookie: COOKIE }],
    [image, "an image, signed in", { "x-meep-build": "a", cookie: COOKIE }],
    ["/api/v1/memos", "no token", {}],
    ["/api/v1/memos", "with the token", { authorization: "Bearer local" }],
  ]);
});

it("サインインか画像を断られたら、番号と一緒に投げる", async () => {
  serve(401, 204);
  await expect(answers(URL)).rejects.toThrow("Not signed in: 401");
  vi.stubGlobal(
    "fetch",
    async () => new Response(null, { status: 429, headers: { "retry-after": "840" } }),
  );
  await expect(answers(URL)).rejects.toThrow(/^Not signed in: 429\. .* wait 840 seconds/);
  serve(204, 400);
  await expect(answers(URL)).rejects.toThrow("The image wasn't stored: 400");
});
