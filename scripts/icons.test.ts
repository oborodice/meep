import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "./icons.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "icons-"));
  writeFileSync(join(dir, "icon.svg"), "角の丸い絵");
  writeFileSync(join(dir, "maskable.svg"), "角まで塗った絵");
});
afterEach(() => {
  rmSync(dir, { recursive: true });
});

// 何をどの大きさで描いたかを、PNG の代わりに返す
const draw = async (svg: string, size: number) => Buffer.from(`${svg} ${size}`);

describe("main", () => {
  it("SVG から、使う大きさの PNG を全部作る", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await main([], draw, dir)).toBe(0);
    const pngs = readdirSync(dir).filter((name) => name.endsWith(".png"));
    expect(
      Object.fromEntries(pngs.map((name) => [name, readFileSync(join(dir, name), "utf8")])),
    ).toEqual({
      "pwa-192.png": "角の丸い絵 192",
      "pwa-512.png": "角の丸い絵 512",
      "maskable-512.png": "角まで塗った絵 512",
      "apple-touch-icon.png": "角まで塗った絵 180",
    });
    expect(log).toHaveBeenCalledWith("apple-touch-icon.png (180x180) from maskable.svg");
  });

  it("描けなければ、理由を出して 1 で終わる", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = async () => {
      throw new Error("The source image cannot be decoded.");
    };
    expect(await main([], failing, dir)).toBe(1);
    expect(error).toHaveBeenCalledWith("The source image cannot be decoded.");
  });

  it("途中の1つが描けなければ、先に描けた PNG も書かない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingLater = async (svg: string, size: number) => {
      if (svg === "角まで塗った絵") throw new Error("The source image cannot be decoded.");
      return draw(svg, size);
    };
    await main([], failingLater, dir);
    expect(readdirSync(dir)).toEqual(["icon.svg", "maskable.svg"]);
  });

  it.each([[["icon.svg"]], [["--all"]]])(
    "引数が %j なら、何も作らずに、使い方を出して 2 で終わる",
    async (args) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await main(args, draw, dir)).toBe(2);
      expect(readdirSync(dir)).toEqual(["icon.svg", "maskable.svg"]);
      expect(error).toHaveBeenCalledWith(expect.stringContaining("usage: node scripts/icons.ts"));
    },
  );
});
