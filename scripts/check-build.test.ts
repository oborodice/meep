import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "./check-build.ts";

let output: string;
const file = (path: string) => join(output, path);
const replace = (path: string, search: string, value: string) => {
  const text = readFileSync(file(path), "utf8");
  expect(text).toContain(search);
  writeFileSync(file(path), text.replace(search, value));
};

const CACHED = ["index.html", "theme.js", "icon.svg", "assets/index.js", "assets/webp.wasm"];

// 設定の揃ったビルド
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  output = mkdtempSync(join(tmpdir(), "check-build-"));
  mkdirSync(file("assets/assets"), { recursive: true });
  const files: Record<string, string> = {
    _headers:
      "# script-src で 'wasm-unsafe-eval' を許す\n/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src data:\n",
    "index.html":
      '<title>100% Notes</title><script type="module" src="/assets/index.js"></script><link rel="modulepreload" crossorigin href="/assets/app-name-abc.js"><link rel="modulepreload" crossorigin href="/assets/start-abc.js"><script src="/theme.js"></script>',
    "manifest.webmanifest": '{"id":"/"}',
    "sw.js": `precache(${JSON.stringify(CACHED.map((url) => ({ revision: null, url })))})`,
  };
  for (const path of [...CACHED, "licenses.txt", "maskable.svg", ...Object.keys(files)])
    writeFileSync(file(`assets/${path}`), files[path] ?? "");
  const config = {
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
    triggers: [{ type: "scheduled", schedule: "30 5 * * *" }],
    env: { DB: { type: "d1", name: "notes" } },
  };
  writeFileSync(file("worker.config.json"), JSON.stringify(config));
});
afterEach(() => {
  rmSync(output, { recursive: true });
});

describe("main", () => {
  it("設定が揃っていれば、通す", () => {
    expect(main([], output)).toBe(0);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each<[string, () => void, string]>([
    [
      "CSP が WebAssembly を許さない",
      () => replace("assets/_headers", "'self' 'wasm-unsafe-eval'", "'self'"),
      "_headers: script-src lacks 'wasm-unsafe-eval'",
    ],
    [
      "index.html に、値の入っていない所がある",
      () => replace("assets/index.html", "100% Notes", "%APP_NAME%"),
      "index.html: no value was filled in for %APP_NAME%",
    ],
    [
      "index.html がテーマのスクリプトを読まない",
      () => replace("assets/index.html", '<script src="/theme.js"></script>', ""),
      "theme.js: missing",
    ],
    [
      "index.html が、アプリを先に取りに行かない",
      () =>
        replace(
          "assets/index.html",
          '<link rel="modulepreload" crossorigin href="/assets/start-abc.js">',
          "",
        ),
      "index.html: doesn't preload the app",
    ],
    [
      "テーマのスクリプトがモジュールになっている",
      () =>
        replace(
          "assets/index.html",
          'script src="/theme.js"',
          'script type="module" src="/theme.js"',
        ),
      "theme.js: missing",
    ],
    [
      "テーマのスクリプトのファイルがない",
      () => rmSync(file("assets/theme.js")),
      "theme.js: missing",
    ],
    ["アイコンがない", () => rmSync(file("assets/icon.svg")), "icon.svg: missing"],
    ["ライセンスの文がない", () => rmSync(file("assets/licenses.txt")), "licenses.txt: missing"],
    [
      "manifest に ID がない",
      () => replace("assets/manifest.webmanifest", '"id":"/"', ""),
      "manifest.webmanifest: the id",
    ],
    ...CACHED.map((path): [string, () => void, string] => [
      `Service Worker が ${path} をキャッシュしない`,
      () => replace("assets/sw.js", `"url":"${path}"`, '"url":"other"'),
      `sw.js: doesn't cache ${path}`,
    ]),
    [
      "知らない URL に画面を返さない",
      () => replace("worker.config.json", "single-page-application", "404-page"),
      "worker.config.json: notFoundHandling isn't for a single page",
    ],
    [
      "どの URL も Worker が先に受ける",
      () => replace("worker.config.json", '["/api/*"]', "true"),
      "worker.config.json: runWorkerFirst lacks /api/*",
    ],
    [
      "API を Worker が先に受けない",
      () => replace("worker.config.json", '"/api/*"', ""),
      "worker.config.json: runWorkerFirst lacks /api/*",
    ],
    [
      "定期処理が毎日でない",
      () => replace("worker.config.json", "30 5 * * *", "30 5 * * 1"),
      "worker.config.json: no daily trigger",
    ],
    [
      "定期処理がない",
      () => replace("worker.config.json", '"triggers"', '"other"'),
      "worker.config.json: no daily trigger",
    ],
    [
      "D1 の ID が入っている",
      () => replace("worker.config.json", '"name":"notes"', '"id":"local-id"'),
      "worker.config.json: the D1 database has the ID local-id",
    ],
  ])("%sなら、それだけを挙げて 1 で終わる", (_, change, problem) => {
    change();
    expect(main([], output)).toBe(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(problem));
    expect(vi.mocked(console.error).mock.calls[0]![0]).not.toContain("\n");
  });

  it("WebAssembly を使わなければ、CSP が許さなくてもよい", () => {
    rmSync(file("assets/assets/webp.wasm"));
    replace("assets/_headers", "'self' 'wasm-unsafe-eval'", "'self'");
    expect(main([], output)).toBe(0);
  });

  it("いくつも違っていれば、全部を挙げる", () => {
    rmSync(file("assets/licenses.txt"));
    replace("worker.config.json", '"/api/*"', "");
    expect(main([], output)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringMatching(/^licenses\.txt: .*\nworker\.config\.json: runWorkerFirst .*$/),
    );
  });

  it("ビルドしていなければ、そう言って 1 で終わる", () => {
    rmSync(file("worker.config.json"));
    expect(main([], output)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("run `npm run build` first"),
    );
  });

  it.each([[["dist"]], [["--all"]]])("引数が %j なら、使い方を出して 2 で終わる", (args) => {
    expect(main(args, output)).toBe(2);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("usage: node scripts/check-build.ts"),
    );
  });
});
