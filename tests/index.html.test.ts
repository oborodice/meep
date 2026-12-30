import { describe, expect, it } from "vitest";
// 画面の入口の HTML を、文字として読む(Vite の ?raw)
import indexHtml from "../index.html?raw";

describe("index.html", () => {
  it("画面の幅を端末の幅に合わせる(合わせないと、スマホが広い画面のレイアウトを縮めて出すため)", () => {
    expect(indexHtml).toMatch(/<meta name="viewport" content="[^"]*\bwidth=device-width\b/);
  });

  it("日本語のページだと伝える(読み上げが、ほかの言語の声で読まないように)", () => {
    expect(indexHtml).toMatch(/<html [^>]*\blang="ja"/);
  });

  it("スクリプトは、どれもファイルから読む(中に書くと、CSP(public/_headers)で動かないため)", () => {
    const scripts = indexHtml.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag).toMatch(/\ssrc="/);
  });
});
