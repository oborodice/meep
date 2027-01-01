import { afterAll, beforeAll, expect, it } from "vitest";
import { attach, drawImage } from "./files.ts";
import { openSmallPage } from "./test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());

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
