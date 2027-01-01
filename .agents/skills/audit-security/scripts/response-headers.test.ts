import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { main } from "./response-headers.ts";

const URL = "http://localhost:4600";

// ビルドの出力のうち、返すファイル(served)と、頼むものを決めるファイル
let folder: string;
let served: string;
let answers: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "served-"));
  served = join(folder, "files");
  mkdirSync(join(served, "assets"), { recursive: true });
  for (const name of ["_headers", "index.html", "assets/a.js", "assets/b.js", "assets/c.css"]) {
    writeFileSync(join(served, name), "");
  }
  answers = join(folder, "answers.mjs");
  writeFileSync(
    answers,
    `export const answers = async (url) => [{ path: "/api", headers: { asked: url }, note: "a list" }];`,
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(folder, { recursive: true }));

const settings = () => ({ servedFiles: served });

// 頼んだ URL を見て答える。頼んだものを順に覚える
function answer(reply: (path: string) => Response) {
  const asked: { path: string; headers: Headers; redirect?: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.slice(URL.length);
    asked.push({ path, headers: new Headers(init.headers), redirect: init.redirect });
    return reply(path);
  });
  return asked;
}
const printed = () => vi.mocked(console.log).mock.calls.map(([text]) => text as string);

it("画面と、ないファイルと、種類ごとに1つのファイルと、渡されたファイルが挙げるものに頼む", async () => {
  const asked = answer(() => new Response(""));
  expect(await main([`${URL}/`, answers], settings)).toBe(0);
  expect(asked.map(({ path }) => path)).toEqual([
    "/",
    "/nothing",
    "/assets/a.js",
    "/assets/c.css",
    "/index.html",
    "/api",
  ]);
  expect(asked.at(-1)!.headers.get("asked")).toBe(URL);
});

it("返すファイルの場所が設定になければ、そう言って、残りに頼む", async () => {
  const asked = answer(() => new Response(""));
  expect(await main([URL], () => ({}))).toBe(0);
  expect(asked.map(({ path }) => path)).toEqual(["/", "/nothing"]);
  expect(printed()[0]).toMatch(/^Left out: the files/);
});

it("見出しが同じ答えはまとめ、違う答えは分け、答えごとに違うだけの見出しは出さない", async () => {
  answer((path) =>
    path === "/nothing"
      ? new Response("{}", { status: 404, headers: { "content-type": "application/json" } })
      : new Response("", {
          headers: { "content-type": "text/plain", etag: path, "x-robots-tag": "noindex" },
        }),
  );
  await main([URL, answers], settings);
  expect(printed()).toEqual([
    [
      "/: 200, text/plain",
      "/assets/a.js: 200, text/plain",
      "/assets/c.css: 200, text/plain",
      "/index.html: 200, text/plain",
      "/api (a list): 200, text/plain",
      "  x-robots-tag: noindex\n",
    ].join("\n"),
    "/nothing: 404, application/json\n  no other headers\n",
  ]);
});

it("種類(content-type)のない答えは、そう出す", async () => {
  const asked = answer(() => new Response(null, { status: 307, headers: { location: "/" } }));
  await main([URL], settings);
  // 移った先でなく、その答えの見出しを見る
  expect(asked[0]!.redirect).toBe("manual");
  expect(printed()[0]).toMatch(/^\/: 307, no content type\n/);
});

it("頼むものを決められなければ、見出しを1つも出さずに、理由を出して 1 で終わる", async () => {
  answer(() => new Response(""));
  const broken = join(folder, "broken.mjs");
  writeFileSync(broken, "export const answers = () => { throw new Error('not signed in'); };");
  expect(await main([URL, broken], settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("not signed in");
  const other = join(folder, "other.mjs");
  writeFileSync(other, "export const asks = [];");
  expect(await main([URL, other], settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(`${other} exports no function answers`);
  expect(console.log).not.toHaveBeenCalled();
});

it("サーバが動いていないか、ビルドがなければ、理由を出して 1 で終わる", async () => {
  answer(() => {
    throw new Error("fetch failed");
  });
  expect(await main([URL], settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("fetch failed");
  expect(await main([URL], () => ({ servedFiles: join(served, "none") }))).toBe(1);
});

it.each([[[]], [["4600"]], [[URL, "a.ts", "b.ts"]], [["--port", "4600"]]])(
  "引数が %j なら、何もせずに、使い方を出して終わる",
  async (args) => {
    const asked = answer(() => new Response(""));
    expect(await main(args, settings)).toBe(WRONG_ARGS);
    expect(asked).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
  },
);
