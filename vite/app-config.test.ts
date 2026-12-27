import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import defaults from "../app.config.ts";
import { loadAppConfig, valuesInHtml } from "./app-config.ts";

// 自分の設定のファイルを置く一時フォルダ。同じファイルは2度読み込まれないため、テストごとに作り、終わったら消す
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-config-"));
});
afterEach(() => rmSync(dir, { recursive: true }));

const localUrl = () => pathToFileURL(join(dir, "app.config.local.ts"));
// 自分の設定のファイルを、一時フォルダに作る。中身は source
function localConfig(source: string): URL {
  writeFileSync(localUrl(), source);
  return localUrl();
}

describe("設定の読み込み", () => {
  it("自分の設定がなければ、既定値のまま", async () => {
    writeFileSync(join(dir, "app.config.ts"), "");
    // エディタの控え
    writeFileSync(join(dir, ".app.config.ts.swp"), "");
    expect(await loadAppConfig(localUrl())).toEqual(defaults);
  });

  it("自分の設定があれば、書いた項目だけ既定値に勝つ", async () => {
    const local = localConfig('export default { name: "My Notes" };\n');
    expect(await loadAppConfig(local)).toEqual({ ...defaults, name: "My Notes" });
  });

  it.each([
    ["何も書いていない", "", "export default"],
    ["既定の書き出しがない", 'export const name = "My Notes";', "export default"],
    ["既定の書き出しが null", "export default null;", "export default"],
    ["既定の書き出しが配列", 'export default ["My Notes"];', "export default"],
    ["知らない項目がある", 'export default { resourcename: "meep-work" };', '"resourcename"'],
    ["値が文字でない", "export default { resourceName: 2 };", '"resourceName"'],
    ["値が undefined", "export default { resourceName: undefined };", '"resourceName"'],
    ["読み込むと落ちる", 'throw new Error("made-up reason");', "made-up reason"],
    ["文法の誤りを含む", 'export default { name: "My Notes" ', "can't be loaded"],
  ])(
    "自分の設定のファイルが「%s」なら、既定値に戻さず、ファイルの名前と理由を挙げて止める",
    async (_, source, reason) => {
      const loading = loadAppConfig(localConfig(source));
      await expect(loading).rejects.toThrow("app.config.local.ts");
      await expect(loading).rejects.toThrow(reason);
    },
  );

  it.each([
    "app.config.locals.ts",
    "app.config.local.js",
    "App.config.local.ts.txt",
    "app.config.ts.txt",
    "App.config.ts",
  ])("自分の設定がなく、名前を書き間違えたらしい %s があれば、それを挙げて止める", async (name) => {
    writeFileSync(join(dir, name), 'export default { resourceName: "meep-work" };');
    await expect(loadAppConfig(localUrl())).rejects.toThrow(`${name} isn't read`);
  });

  it("自分の設定が、先のないリンクなら、読めないと伝えて止める", async () => {
    symlinkSync(join(dir, "missing.ts"), localUrl());
    await expect(loadAppConfig(localUrl())).rejects.toThrow("app.config.local.ts can't be loaded");
  });

  it("自分の設定があれば、似た名前のファイル(控え等)があっても止めない", async () => {
    writeFileSync(join(dir, "app.config.local.ts.bak"), "");
    const local = localConfig('export default { resourceName: "meep-work" };');
    expect(await loadAppConfig(local)).toEqual({ ...defaults, resourceName: "meep-work" });
  });
});

describe("index.html への値の差し込み", () => {
  // プラグインに index.html の中身を渡し、書き換えた結果を返す
  function transform(values: Record<string, string>, html: string): string {
    const hook = valuesInHtml(values).transformIndexHtml;
    if (typeof hook !== "function") throw new Error("transformIndexHtml is not a function");
    return hook.call({} as never, html, {} as never) as string;
  }

  it("index.html は、タブの題を %APP_NAME%、端末のバーの色をテーマごとの %…_BACKGROUND% で書く(じかに書くと、設定や vite.config.ts の値が効かなくなる)", () => {
    const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(indexHtml).toContain("<title>%APP_NAME%</title>");
    expect(indexHtml).toContain(
      '<meta name="theme-color" content="%LIGHT_BACKGROUND%" media="(prefers-color-scheme: light)" />',
    );
    expect(indexHtml).toContain(
      '<meta name="theme-color" content="%DARK_BACKGROUND%" media="(prefers-color-scheme: dark)" />',
    );
  });

  it("渡したどの値も、%名前% をすべて、その値にする", () => {
    const values = { APP_NAME: "Meep", DARK_BACKGROUND: "#1d232a" };
    const html = '<title>%APP_NAME%</title><p>%APP_NAME%</p><meta content="%DARK_BACKGROUND%" />';
    expect(transform(values, html)).toBe(
      '<title>Meep</title><p>Meep</p><meta content="#1d232a" />',
    );
  });

  it('HTML として読まれる文字(& < > ")は書き換える', () => {
    expect(transform({ APP_NAME: `A&B <"C">` }, "<title>%APP_NAME%</title>")).toBe(
      "<title>A&amp;B &lt;&quot;C&quot;&gt;</title>",
    );
  });

  it("replaceAll の記号と同じ文字($$ と $')も、値のとおりに入れる", () => {
    expect(transform({ APP_NAME: "Cash $$ $'" }, "<title>%APP_NAME%</title>")).toBe(
      "<title>Cash $$ $'</title>",
    );
  });
});
