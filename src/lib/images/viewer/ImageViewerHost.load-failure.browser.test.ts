import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memoImage } from "#shared/test/memo";
import ImageViewerHost from "./ImageViewerHost.svelte";
import { viewer } from "./viewer.svelte";

// 大きく見る画面を読み込めないとき(デプロイの後に、古い画面が消えたファイルを読もうとした等)。
// 読み込みを失敗させるには、ファイルの初めから置き換える必要があるため、ImageViewerHost のほかのテストと分ける
vi.mock("./ImageViewer.svelte", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

it("読み込めなければ、記録して閉じた状態に戻す(次に開くときに読み込み直せるように)", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await render(ImageViewerHost);

  viewer.open([memoImage("a")], 0);
  await expect.poll(() => viewer.current).toBeNull();
  expect(error).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

it("読み込めなかった後に、もう一度開くと、読み込み直す", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await render(ImageViewerHost);
  viewer.open([memoImage("a")], 0);
  await expect.poll(() => viewer.current).toBeNull();

  viewer.open([memoImage("a")], 0);
  await expect.poll(() => error.mock.calls.length).toBe(2);
});
