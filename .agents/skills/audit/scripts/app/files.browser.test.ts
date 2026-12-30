import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished } from "vitest";
import { attach, drawImage, drawPhoto, drop, paste } from "./files.ts";
import { openSmallPage } from "../test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());
beforeEach(() => page.show("<textarea></textarea>"));

const names = ["public/icon.svg", "public/pwa-192.png"];

it("ファイルは、渡した所の欄にだけ付ける", async () => {
  await page.show(`<form><input type="file" multiple></form>
    <article><input type="file" multiple></article>`);
  await attach(page.tab.locator("article"), names);
  const attached = await page.tab
    .locator("input")
    .evaluateAll((inputs) =>
      inputs.map((input) => [...(input as HTMLInputElement).files!].map(({ name }) => name)),
    );
  expect(attached).toEqual([[], ["icon.svg", "pwa-192.png"]]);
});

it.each([
  ["貼り付ける", paste, ["paste"]],
  ["落とす", drop, ["dragenter", "dragover", "drop"]],
])(
  "%sと、囲む要素にも、ファイルと文字を持った知らせが、本物と同じ順に届く",
  async (_, give, types) => {
    const received = page.tab.evaluate(
      (last) =>
        new Promise((resolve) => {
          const got: unknown[] = [];
          const receive = (event: Event) => {
            const { clipboardData, dataTransfer } = event as ClipboardEvent & DragEvent;
            const data = (clipboardData ?? dataTransfer)!;
            const files = [...data.files].map(({ name, type, size }) => [name, type, size > 0]);
            got.push([event.type, files, data.getData("text/plain")]);
            event.preventDefault();
            if (event.type === last) resolve(got);
          };
          for (const type of ["paste", "dragenter", "dragover", "drop"])
            document.querySelector("main")!.addEventListener(type, receive);
        }),
      types.at(-1),
    );
    await give(page.tab.locator("textarea"), names, "一緒の文字");
    const files = [
      ["icon.svg", "image/svg+xml", true],
      ["pwa-192.png", "image/png", true],
    ];
    expect(await received).toEqual(types.map((type) => [type, files, "一緒の文字"]));
  },
);

it("文字を渡さなければ、ファイルだけを持つ", async () => {
  const types = page.tab.evaluate(
    () =>
      new Promise((resolve) =>
        document
          .querySelector("textarea")!
          .addEventListener("paste", (event) => resolve(event.clipboardData!.types)),
      ),
  );
  await paste(page.tab.locator("textarea"), names);
  expect(await types).toEqual(["Files"]);
});

it("選んだ大きさ・色・種類の画像を描き、そのまま渡せる", async () => {
  const image = await drawImage(page.tab, 300, 20, { color: "red", type: "webp" });
  expect([image.name, image.mimeType]).toEqual(["300x20.webp", "image/webp"]);
  // ブラウザは名前と中身が違っても開けるため、WebP の印を中身で確かめる
  expect(image.buffer.toString("latin1", 8, 12)).toBe("WEBP");
  const drawn = await page.tab.evaluate(async (data) => {
    const blob = await (await fetch(`data:image/webp;base64,${data}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const context = new OffscreenCanvas(1, 1).getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const [red, green] = context.getImageData(0, 0, 1, 1).data;
    return { size: [bitmap.width, bitmap.height], isRed: red > 200 && green < 50 };
  }, image.buffer.toString("base64"));
  expect(drawn).toEqual({ size: [300, 20], isRed: true });
  await page.show('<form><input type="file"></form>');
  await attach(page.tab.locator("form"), [image]);
  expect(
    await page.tab.locator("input").evaluate((input: HTMLInputElement) => input.files![0].type),
  ).toBe("image/webp");
});

it("写真は、選んだ大きさの JPEG としてファイルに置き、写真のように縮みにくい。描くたびに違う", async () => {
  const folder = mkdtempSync(join(tmpdir(), "meep-photo-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const size = { width: 400, height: 300 };
  const photos = [
    await drawPhoto(page.tab, join(folder, "1.jpg"), size),
    await drawPhoto(page.tab, join(folder, "2.jpg"), size),
  ];
  expect(photos).toEqual([join(folder, "1.jpg"), join(folder, "2.jpg")]);
  await page.show('<form><input type="file" multiple></form>');
  await attach(page.tab.locator("form"), photos);
  const opened = await page.tab.locator("input").evaluate(async (input: HTMLInputElement) => {
    const { width, height } = await createImageBitmap(input.files![0]);
    return { type: input.files![0].type, width, height };
  });
  expect(opened).toEqual({ type: "image/jpeg", ...size });
  const [first, second] = photos.map((path) => readFileSync(path));
  // ブラウザが見る種類は、名前から決まるため、JPEG の印を中身で確かめる
  expect(first.toString("hex", 0, 2)).toBe("ffd8");
  // 本物の写真は、1画素に 0.2〜0.6 バイトほど。1色なら 0.01 バイトもない
  const bytesPerPixel = first.length / (size.width * size.height);
  expect(bytesPerPixel).toBeGreaterThan(0.2);
  expect(bytesPerPixel).toBeLessThan(0.6);
  expect(first.equals(second)).toBe(false);
});
