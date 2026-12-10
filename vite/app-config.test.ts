import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import defaults from "../app.config.ts";
import { appNameInHtml, loadAppConfig } from "./app-config.ts";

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
    const local = localConfig('export default { appName: "My Notes" };\n');
    expect(await loadAppConfig(local)).toEqual({ ...defaults, appName: "My Notes" });
  });
});

describe("タブの題への名前の差し込み", () => {
  // プラグインに index.html の中身を渡し、書き換えた結果を返す
  function transform(appName: string, html: string): string {
    const hook = appNameInHtml(appName).transformIndexHtml;
    if (typeof hook !== "function") throw new Error("transformIndexHtml is not a function");
    return hook.call({} as never, html, {} as never) as string;
  }

  it("index.html のタブの題は、%APP_NAME% で書く(名前をじかに書くと、設定が効かなくなる)", () => {
    const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(indexHtml).toContain("<title>%APP_NAME%</title>");
  });

  it("%APP_NAME% を、すべて名前にする", () => {
    expect(transform("Meep", "<title>%APP_NAME%</title><p>%APP_NAME%</p>")).toBe(
      "<title>Meep</title><p>Meep</p>",
    );
  });

  it('HTML として読まれる文字(& < > ")は書き換える', () => {
    expect(transform(`A&B <"C">`, "<title>%APP_NAME%</title>")).toBe(
      "<title>A&amp;B &lt;&quot;C&quot;&gt;</title>",
    );
  });
});
