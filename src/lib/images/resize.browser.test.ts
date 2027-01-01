import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IMAGE_QUALITY,
  IMAGE_RETRY_QUALITY,
  IMAGE_SIZES,
  MAX_IMAGE_BYTES,
  type ImageKind,
} from "#shared/image";
import { ImageTooLargeError, resizeImage, UnreadableImageError } from "./resize";
import { encodeWebp } from "./webp";

// WebP を作る処理を見張る(どの画質で何回作ったか)。ふだんは本物のまま動き、大きすぎる場合を確かめるときだけ差し替える
vi.mock("./webp", { spy: true });

// 差し替えは、テストの終わりに本物に戻す(設定の restoreMocks は、vi.mock の見張りの差し替えを戻さないため)
afterEach(() => {
  vi.mocked(encodeWebp).mockReset();
});

async function importOriginalWebp(): Promise<typeof encodeWebp> {
  return (await vi.importActual<typeof import("./webp")>("./webp")).encodeWebp;
}

type Color = "red" | "green" | "blue";
const RGB: Record<Color, [number, number, number]> = {
  red: [255, 0, 0],
  green: [0, 255, 0],
  blue: [0, 0, 255],
};

// 帯に塗り分けた画像を作る(columns は左から、rows は上から colors の順。色で、どこが切られ・どう回ったかを見分ける)
type Bands = "columns" | "rows";

function striped(
  width: number,
  height: number,
  colors: Color[],
  bands: Bands = "columns",
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  const length = bands === "columns" ? width : height;
  const band = length / colors.length;
  colors.forEach((color, i) => {
    context.fillStyle = `rgb(${RGB[color].join(",")})`;
    const start = Math.round(i * band);
    const size = Math.ceil(band);
    if (bands === "columns") context.fillRect(start, 0, size, height);
    else context.fillRect(0, start, width, size);
  });
  return canvas;
}

function png(
  width: number,
  height: number,
  colors: Color[] = ["green"],
  bands: Bands = "columns",
): Promise<Blob> {
  return striped(width, height, colors, bands).convertToBlob({ type: "image/png" });
}

// 撮影場所等の代わりに、目印の文字を入れた EXIF(APP1)を、JPEG の頭(SOI の直後)に差し込む。
// orientation は EXIF の回転(6 は、右に90度回して見る)
const SECRET = "SECRET-LOCATION-35.6812N";

async function jpegWithExif(
  width: number,
  height: number,
  colors: Color[],
  orientation: number,
): Promise<Blob> {
  const jpeg = new Uint8Array(
    await (
      await striped(width, height, colors).convertToBlob({ type: "image/jpeg", quality: 1 })
    ).arrayBuffer(),
  );
  const text = new TextEncoder().encode(`${SECRET}\0`);
  // TIFF(リトルエンディアン)。IFD0 に、回転(0x0112)と説明の文字(0x010E)の2つ
  const tiff = new DataView(new ArrayBuffer(8 + 2 + 2 * 12 + 4 + text.length));
  tiff.setUint16(0, 0x4949);
  tiff.setUint16(2, 42, true);
  tiff.setUint32(4, 8, true);
  tiff.setUint16(8, 2, true);
  const textOffset = 8 + 2 + 2 * 12 + 4;
  // 説明の文字(ASCII)
  tiff.setUint16(10, 0x010e, true);
  tiff.setUint16(12, 2, true);
  tiff.setUint32(14, text.length, true);
  tiff.setUint32(18, textOffset, true);
  // 回転(SHORT)
  tiff.setUint16(22, 0x0112, true);
  tiff.setUint16(24, 3, true);
  tiff.setUint32(26, 1, true);
  tiff.setUint16(30, orientation, true);
  tiff.setUint32(34, 0, true);
  new Uint8Array(tiff.buffer).set(text, textOffset);

  const exif = new Uint8Array([
    ...new TextEncoder().encode("Exif\0\0"),
    ...new Uint8Array(tiff.buffer),
  ]);
  const length = exif.length + 2;
  const app1 = new Uint8Array([0xff, 0xe1, length >> 8, length & 0xff, ...exif]);
  return new Blob([jpeg.slice(0, 2), app1, jpeg.slice(2)], { type: "image/jpeg" });
}

// 1×1 の2コマの動く GIF(1コマ目が赤、2コマ目が青。0.1秒ごとに切り替え、繰り返す)。ブラウザは GIF を作れないため、中身を組み立てる
function animatedGif(): Blob {
  // 16進数の並び(空白区切り)を、バイトにする
  const hex = (text: string) => text.split(" ").map((byte) => Number.parseInt(byte, 16));
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
  // コマ: 表示の間隔(0.1秒)・置く場所と大きさ(1×1)・点(色の番号を、LZW で縮めたもの。44 は色 0、4c は色 1)
  const frame = (pixels: string) =>
    hex(`21 f9 04 00 0a 00 00 00 2c 00 00 00 00 01 00 01 00 00 02 02 ${pixels} 01 00`);
  const bytes = [
    ...ascii("GIF89a"),
    ...hex("01 00 01 00 80 00 00"), // 1×1・色の一覧は2色
    ...hex("ff 00 00 00 00 ff"), // 色の一覧: 0 が赤、1 が青
    ...hex("21 ff 0b"),
    ...ascii("NETSCAPE2.0"),
    ...hex("03 01 00 00 00"), // 繰り返す
    ...frame("44"), // 1コマ目: 赤
    ...frame("4c"), // 2コマ目: 青
    ...hex("3b"),
  ];
  return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
}

// 作った画像を読み、指した場所(0〜1 の割合)の点を返す(赤・緑・青・透明さ。どれも 0〜255。透明さは 0 が透明)
async function pixelAt(blob: Blob, x: number, y: number): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(blob);
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(Math.floor(x * bitmap.width), Math.floor(y * bitmap.height), 1, 1)
    .data;
}

// 指した場所の、いちばん強い色
async function colorAt(blob: Blob, x: number, y: number): Promise<Color> {
  const [r, g, b] = await pixelAt(blob, x, y);
  const max = Math.max(r!, g!, b!);
  return max === r ? "red" : max === g ? "green" : "blue";
}

async function sizeOf(blob: Blob): Promise<{ width: number; height: number }> {
  const { width, height } = await createImageBitmap(blob);
  return { width, height };
}

async function contains(blob: Blob, text: string): Promise<boolean> {
  return new TextDecoder("latin1").decode(await blob.arrayBuffer()).includes(text);
}

describe("大きさ", () => {
  it.each([
    ["横長(ふつうの写真)", 4000, 3000, 1600, 1200],
    ["縦長(細長い画像とみなす境目)", 1000, 2500, 640, 1600],
  ])("%sの大きな画像は、長い辺を上限まで縮め、形を保つ", async (_, width, height, w, h) => {
    const resized = await resizeImage(await png(width, height));
    expect(resized).toMatchObject({ width: w, height: h });
    expect(await sizeOf(resized.large)).toEqual({ width: w, height: h });
  });

  it.each([
    ["横", 4000, 1000, 3200, 800],
    ["縦(境目のすぐ上)", 2000, 5002, 1012, 2530],
  ])(
    "%sに細長い大きな画像は、点の数を、1辺が上限の正方形と同じまで縮め、形を保つ",
    async (_, width, height, w, h) => {
      const resized = await resizeImage(await png(width, height));
      expect(resized).toMatchObject({ width: w, height: h });
      expect(await sizeOf(resized.large)).toEqual({ width: w, height: h });
    },
  );

  it.each([
    ["長い辺を、WebP で作れる長さまで縮める", 100, 20000, 82, 16383],
    ["短い辺を、1ピクセルより細くしない(横)", 40000, 1, 16383, 1],
    ["短い辺を、1ピクセルより細くしない(縦)", 1, 40000, 1, 16383],
  ])("とても細長い画像は、%s", async (_, width, height, w, h) => {
    const resized = await resizeImage(await png(width, height));
    expect(resized).toMatchObject({ width: w, height: h });
    expect(await sizeOf(resized.large)).toEqual({ width: w, height: h });
  });

  it.each([
    ["ふつうの形の", 300, 200],
    ["細長い", 300, 1700],
  ])("上限より小さい、%s画像は、大きくしない", async (_, width, height) => {
    const resized = await resizeImage(await png(width, height));
    expect(resized).toMatchObject({ width, height });
    expect(await sizeOf(resized.large)).toEqual({ width, height });
  });

  it.each([
    ["横長", 3000, 1000, "columns"],
    ["縦長", 1000, 3000, "rows"],
  ] as const)(
    "%sの画像のサムネイルは、真ん中を正方形に切って、1辺を上限まで縮める",
    async (_, width, height, bands) => {
      // 長い辺の向きに、両端・真ん中で色を分ける。真ん中の正方形は緑だけ
      const resized = await resizeImage(await png(width, height, ["red", "green", "blue"], bands));
      expect(await sizeOf(resized.thumb)).toEqual({
        width: IMAGE_SIZES.thumb,
        height: IMAGE_SIZES.thumb,
      });
      for (const [x, y] of [
        [0.02, 0.02],
        [0.5, 0.5],
        [0.98, 0.98],
      ] as const) {
        expect(await colorAt(resized.thumb, x, y)).toBe("green");
      }
    },
  );

  it("短い辺が上限より短い画像のサムネイルは、短い辺の大きさの正方形(大きくしない)", async () => {
    const resized = await resizeImage(await png(300, 200));
    expect(await sizeOf(resized.thumb)).toEqual({ width: 200, height: 200 });
  });
});

describe("写真の向きとメタデータ", () => {
  it("EXIF の回転を反映して描き直す(右に90度回して見る写真は、縦横が入れ替わる)", async () => {
    // 左が赤・右が青の横長。右に90度回すと、上が赤・下が青の縦長になる
    const resized = await resizeImage(await jpegWithExif(200, 100, ["red", "blue"], 6));
    expect(resized).toMatchObject({ width: 100, height: 200 });
    expect(await colorAt(resized.large, 0.5, 0.1)).toBe("red");
    expect(await colorAt(resized.large, 0.5, 0.9)).toBe("blue");
  });

  it("作った画像には、元の画像のメタデータ(EXIF)が残らない", async () => {
    const original = await jpegWithExif(200, 100, ["red", "blue"], 1);
    // 確かめ方の確かめ: 元の画像には目印がある
    expect(await contains(original, SECRET)).toBe(true);

    const resized = await resizeImage(original);
    for (const blob of [resized.large, resized.thumb]) {
      expect(await contains(blob, SECRET)).toBe(false);
      expect(await contains(blob, "Exif")).toBe(false);
      expect(await contains(blob, "EXIF")).toBe(false);
    }
  });
});

// 上限を1バイト超えた中身
function oversized(kind: ImageKind): Blob {
  return new Blob([new Uint8Array(MAX_IMAGE_BYTES[kind] + 1)], { type: "image/webp" });
}

describe("形式", () => {
  it("大きい画像もサムネイルも WebP で作る", async () => {
    const resized = await resizeImage(await png(300, 200));
    expect(resized.type).toBe("image/webp");
    for (const blob of [resized.large, resized.thumb]) {
      expect(blob.type).toBe("image/webp");
      // 中身も WebP(頭が RIFF・WEBP)
      expect(await contains(blob.slice(0, 12), "RIFF")).toBe(true);
      expect(await contains(blob.slice(0, 12), "WEBP")).toBe(true);
    }
  });

  // Safari は canvas から WebP を作れず、頼むと PNG で返す。canvas に頼らずに作ることを、PNG で返すふりをして確かめる
  it("ブラウザの canvas が WebP を作れなくても、WebP で作る", async () => {
    const input = await png(300, 200);
    const convert = OffscreenCanvas.prototype.convertToBlob;
    vi.spyOn(OffscreenCanvas.prototype, "convertToBlob").mockImplementation(function (
      this: OffscreenCanvas,
      options,
    ) {
      return convert.call(this, { ...options, type: "image/png" });
    });

    const resized = await resizeImage(input);
    expect(resized.large.type).toBe("image/webp");
    expect(await contains(resized.large.slice(0, 12), "WEBP")).toBe(true);
  });

  // 決めた動き。元が GIF でも作り直すため、動きは残らない(動く GIF への対応は、今はしない)
  it("動く GIF は、最初の1コマの止まった WebP にする", async () => {
    // 確かめ方の確かめ: 組み立てた GIF は2コマあり、2コマ目は青(ImageDecoder は Chromium にある)
    const gif = animatedGif();
    const decoder = new ImageDecoder({ data: await gif.arrayBuffer(), type: "image/gif" });
    await decoder.tracks.ready;
    expect(decoder.tracks.selectedTrack?.frameCount).toBe(2);
    const second = (await decoder.decode({ frameIndex: 1 })).image;
    const canvas = new OffscreenCanvas(1, 1);
    canvas.getContext("2d")!.drawImage(second, 0, 0);
    expect(await colorAt(await canvas.convertToBlob({ type: "image/png" }), 0, 0)).toBe("blue");
    second.close();
    decoder.close();

    const resized = await resizeImage(gif);
    expect(resized.large.type).toBe("image/webp");
    expect(await colorAt(resized.large, 0.5, 0.5)).toBe("red");
    // 動く WebP は、中に ANIM を持つ
    expect(await contains(resized.large, "ANIM")).toBe(false);
  });

  it("透明な部分は、透明のまま残す(塗りつぶさない)", async () => {
    // 左半分が透明、右半分が緑
    const canvas = new OffscreenCanvas(200, 100);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "rgb(0,255,0)";
    context.fillRect(100, 0, 100, 100);
    const resized = await resizeImage(await canvas.convertToBlob({ type: "image/png" }));

    expect((await pixelAt(resized.large, 0.1, 0.5))[3]).toBe(0);
    expect((await pixelAt(resized.large, 0.9, 0.5))[3]).toBe(255);
  });
});

describe("読めない・大きすぎる", () => {
  it("画像として読めないファイルは UnreadableImageError", async () => {
    const file = new Blob(["not an image"], { type: "image/heic" });
    await expect(resizeImage(file)).rejects.toThrow(UnreadableImageError);
  });

  it("上限に収まれば、下げる前の画質で1回ずつ作り、作り直さない", async () => {
    await resizeImage(await png(300, 200));
    expect(vi.mocked(encodeWebp).mock.calls.map(([, quality]) => quality)).toEqual([
      IMAGE_QUALITY,
      IMAGE_QUALITY,
    ]);
  });

  it("上限を超えたら画質を下げて作り直し、収まればそれを使う", async () => {
    const original = await importOriginalWebp();
    // 下げる前の画質で作ったものは、上限を1バイト超えたことにする
    vi.mocked(encodeWebp).mockImplementation(async (image, quality) =>
      quality === IMAGE_RETRY_QUALITY ? original(image, quality) : oversized("large"),
    );

    const resized = await resizeImage(await png(300, 200));
    expect(resized.large.size).toBeLessThanOrEqual(MAX_IMAGE_BYTES.large);
    expect(resized.thumb.size).toBeLessThanOrEqual(MAX_IMAGE_BYTES.thumb);
    // 大きい画像・サムネイルの順に、それぞれ下げる前の画質で作り、下げて1回だけ作り直す
    expect(vi.mocked(encodeWebp).mock.calls.map(([, quality]) => quality)).toEqual([
      IMAGE_QUALITY,
      IMAGE_RETRY_QUALITY,
      IMAGE_QUALITY,
      IMAGE_RETRY_QUALITY,
    ]);
  });

  it.each(["large", "thumb"] as const)(
    "%s が画質を下げても上限を超えたら ImageTooLargeError",
    async (kind) => {
      const original = await importOriginalWebp();
      // 300×200 を渡すため、サムネイル(正方形)と大きい画像(横長)は、形で見分けられる
      vi.mocked(encodeWebp).mockImplementation(async (image, quality) => {
        const isThumb = image.width === image.height;
        return isThumb === (kind === "thumb") ? oversized(kind) : original(image, quality);
      });

      await expect(resizeImage(await png(300, 200))).rejects.toThrow(ImageTooLargeError);
    },
  );
});
