import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { webp } from "../../../test/images";
import ImageDownloadButton from "./ImageDownloadButton.svelte";
import { loadImageToSave, saveImage } from "./save-image";
import { quietPeriod } from "../../../test/wait";
import { tooltipText } from "../../../test/tooltip";
import { placement, spinner } from "../../../test/placement";
import { emulateTouchScreen, touchSize } from "../../../test/touch";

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

describe("大きさ", () => {
  const size = async () => {
    vi.mocked(loadImageToSave).mockResolvedValue(webp());
    await render(ImageDownloadButton, { memoId: "m", id: "a" });
    const { width, height } = button.element().getBoundingClientRect();
    return { width, height };
  };

  it("指で触る端末(スマホ)では、指で押す大きさにする", async () => {
    await emulateTouchScreen();
    expect(await size()).toEqual({ width: touchSize(), height: touchSize() });
  });

  it("マウスが主の端末(PC)では、小さいまま", async () => {
    const { width, height } = await size();
    expect(width).toBeLessThan(touchSize());
    expect(height).toBeLessThan(touchSize());
  });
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

it("読んでいる間は、色だけでなく、アイコンを回る印に替える(読み上げず、ボタンの大きさも変えない)。読めたら戻す", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<Blob>();
  vi.mocked(loadImageToSave).mockReturnValue(promise);
  await render(ImageDownloadButton, { memoId: "m", id: "a" });
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  const busy = placement(button.element());
  const mark = spinner(button.element())!;
  expect(mark.getBoundingClientRect().width).toBeGreaterThan(0);
  expect(mark.closest("[aria-hidden='true']")).not.toBeNull();
  // 印は、押せないボタンの薄い色ではなく、大きく見る画面の文字と同じ白(暗い背景の上で、薄いと見えないため)
  expect(getComputedStyle(mark).color).toBe("rgb(255, 255, 255)");
  await expect.element(button).toHaveAccessibleName("ダウンロード");
  finish(webp());
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  expect(spinner(button.element())).toBeNull();
  expect(button.element().querySelector("svg")).not.toBeNull();
  expect(placement(button.element())).toEqual(busy);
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
