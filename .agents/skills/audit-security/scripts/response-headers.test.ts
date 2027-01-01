import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { main } from "./response-headers.ts";

const URL = "http://localhost:4600";
const stop = vi.fn(async () => {});
const start = vi.fn(async (_port: number) => ({ url: URL, stop }));

// ビルドの出力のうち、返すファイル
let served: string;
beforeEach(() => {
  served = mkdtempSync(join(tmpdir(), "served-"));
  mkdirSync(join(served, "assets"));
  for (const name of ["_headers", "index.html", "assets/a.js", "assets/b.js", "assets/c.css"]) {
    writeFileSync(join(served, name), "");
  }
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(served, { recursive: true }));

const SIGN_IN = "/api/app/auth/sign-in";
const COOKIE = "meep_token=abc";
const IMAGE = "/api/app/images/00000000-0000-4000-8000-000000000000/thumb";

type Asked = { path: string; headers: Headers; method?: string; body?: unknown };

// 頼んだ URL を見て答える。頼んだものを順に覚える。サインインには、いつも Cookie を渡す
function answer(reply: (path: string, method?: string) => Response): Asked[] {
  const asked: Asked[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.slice(URL.length);
    const { method, body } = init;
    asked.push({ path, headers: new Headers(init.headers), method, body });
    if (path === SIGN_IN)
      return new Response(null, { status: 204, headers: { "set-cookie": `${COOKIE}; HttpOnly` } });
    return reply(path, method);
  });
  return asked;
}
const printed = () => vi.mocked(console.log).mock.calls.map(([text]) => text as string);

it("渡したポートで出し、種類ごとに1つのファイルと、ないファイルと、API に頼み、サーバを止める", async () => {
  const asked = answer(() => new Response(""));
  expect(await main(["4600"], start, served)).toBe(0);
  expect(start).toHaveBeenCalledWith(4600);
  expect(asked.map(({ path }) => path)).toEqual([
    SIGN_IN,
    IMAGE,
    "/",
    "/nothing",
    "/assets/a.js",
    "/assets/c.css",
    "/index.html",
    "/api/health",
    "/api/nothing",
    "/api/app/changes",
    "/api/app/changes",
    "/api/app/changes",
    IMAGE,
    "/api/v1/memos",
    "/api/v1/memos",
  ]);
  expect(stop).toHaveBeenCalledOnce();
});

it("画面用の API には版の名前のありとなしとサインインした端末として、外部用の API にはトークンのありとなしで頼む", async () => {
  const asked = answer(() => new Response(""));
  await main(["4600"], start, served);
  const sent = (api: string, name: string) =>
    asked.filter(({ path }) => path.startsWith(api)).map(({ headers }) => headers.get(name));
  expect(sent("/api/app/changes", "x-meep-build")).toEqual([null, "a", "a"]);
  expect(sent("/api/app/changes", "cookie")).toEqual([null, null, COOKIE]);
  expect(sent("/api/v1/", "authorization")).toEqual([null, "Bearer local"]);
});

it("画像を、サインインした端末として1枚置いてから、読む", async () => {
  const asked = answer(() => new Response(""));
  await main(["4600"], start, served);
  const [put, get] = asked.filter(({ path }) => path === IMAGE);
  expect([put!.method, put!.body]).toEqual(["PUT", "RIFF    WEBP"]);
  expect([...put!.headers]).toEqual([
    ["content-type", "image/webp"],
    ["cookie", COOKIE],
    ["x-meep-build", "a"],
  ]);
  expect(get!.method).toBeUndefined();
  expect(get!.headers.get("cookie")).toBe(COOKIE);
});

it("画像を置けなければ、見出しを1つも出さずに、サーバを止め、理由を出して 1 で終わる", async () => {
  answer((_, method) => new Response("{}", { status: method === "PUT" ? 400 : 200 }));
  expect(await main(["4600"], start, served)).toBe(1);
  expect(stop).toHaveBeenCalledOnce();
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith("The image wasn't stored: 400");
});

it("見出しが同じ答えはまとめ、違う答えは分け、答えごとに違うだけの見出しは出さない", async () => {
  answer((path) =>
    path === "/api/nothing"
      ? new Response("{}", { status: 404, headers: { "content-type": "application/json" } })
      : new Response("", {
          headers: { "content-type": "text/plain", etag: path, "x-robots-tag": "noindex" },
        }),
  );
  await main(["4600"], start, served);
  expect(printed()).toEqual([
    [
      "/: 200, text/plain",
      "/nothing: 200, text/plain",
      "/assets/a.js: 200, text/plain",
      "/assets/c.css: 200, text/plain",
      "/index.html: 200, text/plain",
      "/api/health: 200, text/plain",
      "/api/app/changes (no build named): 200, text/plain",
      "/api/app/changes (not signed in): 200, text/plain",
      "/api/app/changes (signed in): 200, text/plain",
      `${IMAGE} (an image, signed in): 200, text/plain`,
      "/api/v1/memos (no token): 200, text/plain",
      "/api/v1/memos (with the token): 200, text/plain",
      "  x-robots-tag: noindex\n",
    ].join("\n"),
    "/api/nothing: 404, application/json\n  no other headers\n",
  ]);
});

it("種類(content-type)のない答えは、そう出す", async () => {
  answer((_, method) =>
    method === "PUT"
      ? new Response(null, { status: 204 })
      : new Response(null, { status: 307, headers: { location: "/" } }),
  );
  await main(["4600"], start, served);
  expect(printed()[0]).toMatch(/^\/: 307, no content type\n/);
});

it("途中で頼めなくなっても、サーバを止め、理由を出して 1 で終わる", async () => {
  answer(() => {
    throw new Error("fetch failed");
  });
  expect(await main(["4600"], start, served)).toBe(1);
  expect(stop).toHaveBeenCalledOnce();
  expect(console.error).toHaveBeenCalledWith("fetch failed");
});

it("サインインを断られたら、見出しを1つも出さずに、サーバを止め、理由を出して 1 で終わる", async () => {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
  expect(await main(["4600"], start, served)).toBe(1);
  expect(stop).toHaveBeenCalledOnce();
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith("Not signed in: 500");
});

it("ビルドがなければ、サーバを出さずに 1 で終わる", async () => {
  expect(await main(["4600"], start, join(served, "none"))).toBe(1);
  expect(start).not.toHaveBeenCalled();
});

it.each([[[]], [["4600", "4601"]], [["port"]], [["0"]], [["--port", "4600"]]])(
  "引数が %j なら、何もせずに、使い方を出して終わる",
  async (args) => {
    expect(await main(args, start, served)).toBe(WRONG_ARGS);
    expect(start).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
  },
);
