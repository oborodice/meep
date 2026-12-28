import { tick } from "svelte";
import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { webp } from "../../../test/images";
import { gate } from "../../../test/gate";
import ImageDownloadButton from "./ImageDownloadButton.svelte";
import { loadImageToSave, saveImage } from "./save-image";
import { quietPeriod } from "../../../test/wait";
import { tooltipText } from "../../../test/tooltip";
import { spinner } from "../../../test/placement";

// 画像の読み方と保存の仕方は差し替える(どちらも save-image のテストで確かめている)
vi.mock("./save-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./save-image")>()),
  loadImageToSave: vi.fn(),
  saveImage: vi.fn(async () => {}),
  // 名前の作り方は save-image のテストで確かめている。ここは、画像の形式を渡して作った名前で保存するか
  imageFileName: vi.fn((type: string) => `name-of-${type}`),
}));

const button = page.getByRole("button", { name: "ダウンロード" });

beforeEach(() => {
  vi.mocked(loadImageToSave).mockReset();
});

it("マウスを重ねた・キーボードで選んだときにも、名前を出す(アイコンだけでは何をするか分かりにくいため)", async () => {
  vi.mocked(loadImageToSave).mockResolvedValue(webp());
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  expect(await tooltipText(button)).toBe("ダウンロード");
});

it("大きい画像を読み終えるまでは押せず、読めたら押せる。押すと、その画像を名前を付けて保存する", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<Blob>();
  vi.mocked(loadImageToSave).mockReturnValue(promise);
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toBeDisabled();
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  expect(loadImageToSave).toHaveBeenCalledWith("m", "a");

  // 形式は、ほかの画像と違うものにする(決まった形式で名前を作っていたら気付けるように)
  const blob = new Blob(["image"], { type: "image/x-test" });
  finish(blob);
  await expect.element(button).toBeEnabled();
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  await button.click();
  expect(saveImage).toHaveBeenCalledWith(blob, `name-of-${blob.type}`);
});

// どれだけの間押せなくするかは、saving のテストで確かめている
it("続けて押しても、済むまでは、もう一度は保存しない。待っていることを伝え、選択はボタンに残す。済んだら、また押せる", async () => {
  vi.mocked(loadImageToSave).mockResolvedValue(webp());
  const { opened, open } = gate();
  vi.mocked(saveImage).mockReturnValueOnce(opened);
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toBeEnabled();
  (button.element() as HTMLButtonElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  await userEvent.keyboard("{Enter}");
  await button.click({ force: true });
  expect(saveImage).toHaveBeenCalledOnce();
  await expect.element(button).toHaveFocus();

  open();
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  await expect.element(button).toBeEnabled();
  await button.click();
  expect(saveImage).toHaveBeenCalledTimes(2);
});

it("すぐ済んでも、続けて2度押しただけでは、もう一度は保存しない。待っているとは伝えない", async () => {
  vi.mocked(loadImageToSave).mockResolvedValue(webp());
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toBeEnabled();
  const element = button.element() as HTMLButtonElement;
  // 本物の時計で動く、押せない間に確かめ終えるよう、ブラウザの操作を挟まずに続けて押す
  element.click();
  await vi.mocked(saveImage).mock.results[0].value;
  await tick();
  expect(element.getAttribute("aria-disabled")).toBe("true");
  expect(element.getAttribute("aria-busy")).toBe("false");
  element.click();
  expect(saveImage).toHaveBeenCalledOnce();
});

it("保存した後に次の画像に移ったら、その画像をすぐ保存できる", async () => {
  const [first, next] = [webp(), webp()];
  vi.mocked(loadImageToSave).mockResolvedValueOnce(first).mockResolvedValueOnce(next);
  // 前の画像の保存は、済まないままにする
  vi.mocked(saveImage).mockReturnValueOnce(new Promise(() => {}));
  const { rerender } = await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toBeEnabled();
  await button.click();
  expect(vi.mocked(saveImage).mock.lastCall![0]).toBe(first);
  await rerender({ id: "b" });
  await expect.element(button).toBeEnabled();
  await button.click();
  expect(vi.mocked(saveImage).mock.lastCall![0]).toBe(next);
});

it("画像が替わって読み直している間も、選択はボタンに残し、押しても保存しない(disabled にすると、選択がページへ外れ、キーボードで続けられないため)", async () => {
  vi.mocked(loadImageToSave)
    .mockResolvedValueOnce(webp())
    .mockReturnValueOnce(new Promise(() => {}));
  const { rerender } = await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toBeEnabled();
  (button.element() as HTMLButtonElement).focus();
  await rerender({ id: "b" });
  await expect.element(button).toBeDisabled();
  await quietPeriod();
  await expect.element(button).toHaveFocus();
  await button.click({ force: true });
  expect(saveImage).not.toHaveBeenCalled();
});

// 回る印の大きさ・色は、IconButton のテストで確かめている
it("読んでいる間は、色だけでなく、アイコンを回る印に替える。読めたら戻す", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<Blob>();
  vi.mocked(loadImageToSave).mockReturnValue(promise);
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  expect(spinner(button.element())).not.toBeNull();
  finish(webp());
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  expect(spinner(button.element())).toBeNull();
  expect(button.element().querySelector("svg")).not.toBeNull();
});

it("読めなかったら(オフラインで端末にもない・通信の失敗等)、押せないまま。読んでいる間とは分け、待っているとは伝えない", async () => {
  vi.mocked(loadImageToSave).mockResolvedValue(undefined);
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await vi.waitFor(() => expect(loadImageToSave).toHaveBeenCalled());
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  await expect.element(button).toBeDisabled();
  expect(spinner(button.element())).toBeNull();
});

it("画像が替わったら読み直し、替わる前の画像の読み終わりは使わない", async () => {
  const resolvers: Record<string, (blob: Blob) => void> = {};
  vi.mocked(loadImageToSave).mockImplementation(
    (_memoId, id) => new Promise((resolve) => (resolvers[id] = resolve)),
  );
  const { rerender } = await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await rerender({ id: "b" });
  expect(loadImageToSave).toHaveBeenLastCalledWith("m", "b");

  resolvers.a(webp());
  await quietPeriod();
  await expect.element(button).toBeDisabled();
  await expect.element(button).toHaveAttribute("aria-busy", "true");

  const blob = webp();
  resolvers.b(blob);
  await expect.element(button).toBeEnabled();
  await button.click();
  expect(vi.mocked(saveImage).mock.lastCall![0]).toBe(blob);
});
