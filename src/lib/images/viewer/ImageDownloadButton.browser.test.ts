import { beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { UnauthorizedError } from "#shared/api";
import { webp } from "../../../test/images";
import { loadImage } from "../load";
import ImageDownloadButton from "./ImageDownloadButton.svelte";
import { saveImage } from "./save-image";

// 画像の読み方と保存の仕方は差し替える(保存の仕方は save-image のテストで確かめている)
vi.mock("../load", () => ({ loadImage: vi.fn() }));
vi.mock("./save-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./save-image")>()),
  saveImage: vi.fn(async () => {}),
}));

const button = page.getByRole("button", { name: "ダウンロード" });

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
  vi.mocked(saveImage).mockClear();
});

it("マウスを重ねたときにも、名前を出す(アイコンだけでは何をするか分かりにくいため)", async () => {
  vi.mocked(loadImage).mockResolvedValue(webp());
  await render(ImageDownloadButton, { id: "a" });
  await expect.element(button).toHaveAttribute("title", "ダウンロード");
});

it("大きい画像を読み終えるまでは押せず、読めたら押せる。押すと、その画像を名前を付けて保存する", async () => {
  let finish!: (blob: Blob) => void;
  vi.mocked(loadImage).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await render(ImageDownloadButton, { id: "a" });
  await expect.element(button).toBeDisabled();
  expect(loadImage).toHaveBeenCalledWith("a", "large");

  const blob = webp();
  finish(blob);
  await expect.element(button).toBeEnabled();
  await button.click();
  // 名前は、保存した日時から作る(作り方は save-image のテスト)
  expect(saveImage).toHaveBeenCalledWith(
    blob,
    expect.stringMatching(/^Test App-\d{8}-\d{6}\.webp$/),
  );
});

it("読めなかったら(オフラインで端末にもない等)、押せないまま", async () => {
  vi.mocked(loadImage).mockResolvedValue(undefined);
  await render(ImageDownloadButton, { id: "a" });
  await vi.waitFor(() => expect(loadImage).toHaveBeenCalled());
  await expect.element(button).toBeDisabled();
});

it("読むのに失敗したら(通信の失敗等)、押せないまま。サインインが要るときは記録しない(同期の処理が画面に出すため)", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(loadImage).mockRejectedValueOnce(new Error("通信の失敗"));
  await render(ImageDownloadButton, { id: "a" });
  await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
  await expect.element(button).toBeDisabled();

  vi.mocked(loadImage).mockRejectedValueOnce(new UnauthorizedError());
  await render(ImageDownloadButton, { id: "b" });
  await vi.waitFor(() => expect(loadImage).toHaveBeenCalledTimes(2));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(logged).toHaveBeenCalledOnce();
});

it("画像が替わったら読み直し、替わる前の画像の読み終わりは使わない", async () => {
  const resolvers: Record<string, (blob: Blob) => void> = {};
  vi.mocked(loadImage).mockImplementation(
    (id) => new Promise((resolve) => (resolvers[id] = resolve)),
  );
  const { rerender } = await render(ImageDownloadButton, { id: "a" });
  await rerender({ id: "b" });
  expect(loadImage).toHaveBeenLastCalledWith("b", "large");

  resolvers.a(webp());
  await new Promise((resolve) => setTimeout(resolve, 50));
  await expect.element(button).toBeDisabled();

  const blob = webp();
  resolvers.b(blob);
  await expect.element(button).toBeEnabled();
  await button.click();
  expect(vi.mocked(saveImage).mock.lastCall![0]).toBe(blob);
});
