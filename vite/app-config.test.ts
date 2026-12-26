import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import defaults from "../app.config.ts";
import { loadAppConfig, valuesInHtml } from "./app-config.ts";

// 自分の設定のファイルを置く一時フォルダ。テストが終わったら消す
const dir = mkdtempSync(join(tmpdir(), "app-config-"));
afterAll(() => rmSync(dir, { recursive: true }));

// 自分の設定のファイルを、一時フォルダに作る。中身は source
function localConfig(source: string): URL {
  const file = join(dir, "app.config.local.ts");
  writeFileSync(file, source);
  return pathToFileURL(file);
}

describe("設定の読み込み", () => {
  it("自分の設定がなければ、既定値のまま", async () => {
    const missing = pathToFileURL(join(dir, "missing", "app.config.local.ts"));
    expect(await loadAppConfig(missing)).toEqual(defaults);
  });

  it("自分の設定があれば、書いた項目だけ既定値に勝つ", async () => {
    const local = localConfig('export default { name: "My Notes" };\n');
    expect(await loadAppConfig(local)).toEqual({ ...defaults, name: "My Notes" });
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
