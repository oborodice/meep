import { describe, expect, it } from "vitest";
// 画面の入口の HTML を、文字として読む(Vite の ?raw)
import indexHtml from "./index.html?raw";

describe("index.html", () => {
  it("スクリプトは、どれもファイルから読む(中に書くと、CSP(public/_headers)で動かないため)", () => {
    const scripts = indexHtml.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag).toMatch(/\ssrc="/);
  });
});
