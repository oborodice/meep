import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memoImage } from "#shared/test/memo";
import { loadImage } from "../load";
import ImageViewerHost from "./ImageViewerHost.svelte";
import { viewer } from "./viewer.svelte";
import { markHistory } from "../../../test/history";
import { webp } from "../../../test/images";

// 大きく見る画面そのものは、ImageViewer のテストで確かめる。ここでは、開いた・閉じたとのつなぎだけ
vi.mock("../load", () => ({ loadImage: vi.fn(async () => webp()) }));

const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });

let mark: ReturnType<typeof markHistory>;

beforeEach(() => {
  mark = markHistory();
});

afterEach(async () => {
  viewer.close();
  await mark.settled();
});

it("開くまでは出さない", async () => {
  await render(ImageViewerHost);
  await expect.element(dialog).not.toBeInTheDocument();
});

it("開くと、渡した並びの始めの画像から出す", async () => {
  await render(ImageViewerHost);
  viewer.open([memoImage("a"), memoImage("b")], 1);
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  expect(loadImage).toHaveBeenCalledWith("b", expect.anything());
});

it("画面で閉じると、何も出していない状態に戻す", async () => {
  await render(ImageViewerHost);
  viewer.open([memoImage("a")], 0);
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(viewer.current).toBeNull();
});

it("消えたら(サインイン画面に切り替わった等)、閉じた状態にする(戻ったときに開き直さない)", async () => {
  const { unmount } = await render(ImageViewerHost);
  viewer.open([memoImage("a")], 0);
  await expect.element(dialog).toBeInTheDocument();
  unmount();
  expect(viewer.current).toBeNull();
  await render(ImageViewerHost);
  await expect.element(dialog).not.toBeInTheDocument();
});
