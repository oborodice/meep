// public/ のアイコンの SVG から、PNG を全部作り直す。SVG を変えた後に動かす。
// 描くのは、テストのために入れてある Chromium。ImageMagick は、SVG を描く部品が入れ方で変わり、
// 備え付けの部品だと、この絵の透明度が落ちて黒い縁が付く
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";

const USAGE = "usage: node scripts/icons.ts";
const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));

// size は、PNG の1辺の長さ(px)
const ICONS = [
  { png: "pwa-192.png", svg: "icon.svg", size: 192 },
  { png: "pwa-512.png", svg: "icon.svg", size: 512 },
  { png: "maskable-512.png", svg: "maskable.svg", size: 512 },
  // iPhone は角を自分で丸く切り抜くため、角まで塗ってある maskable.svg から作る
  { png: "apple-touch-icon.png", svg: "maskable.svg", size: 180 },
];

// svg の中身を、1辺が size の PNG に描く
type Draw = (svg: string, size: number) => Promise<Uint8Array>;

const drawInChromium: Draw = async (svg, size) => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await page.setContent(
      `<style>body { margin: 0 } img { display: block; width: 100vw }</style><img src="${src}">`,
    );
    // 読めない SVG なら、欠けた絵を写さずに、ここで止まる
    await page.evaluate("document.images[0].decode()");
    // 角の外を、白く塗らずに透明のまま残す
    return await page.screenshot({ omitBackground: true });
  } finally {
    await browser.close();
  }
};

// dir は、SVG を読み、PNG を書くフォルダ。終わりの番号を返す
export async function main(args: string[], draw: Draw, dir: string): Promise<number> {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    // 途中で描けなくなったときに、新しい PNG と古い PNG が混ざらないよう、全部描けてから書く
    const drawn = [];
    for (const icon of ICONS) {
      const image = await draw(readFileSync(join(dir, icon.svg), "utf8"), icon.size);
      drawn.push({ ...icon, image });
    }
    for (const { png, svg, size, image } of drawn) {
      writeFileSync(join(dir, png), image);
      console.log(`${png} (${size}x${size}) from ${svg}`);
    }
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2), drawInChromium, PUBLIC);
