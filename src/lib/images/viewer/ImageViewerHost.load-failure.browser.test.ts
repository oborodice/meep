import { tick } from "svelte";
import { expect, it, onTestFinished, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { expectAnnounced } from "../../../test/announced";
import { isVisuallyHidden } from "../../../test/visually-hidden";
import Announcer from "../../ui/Announcer.svelte";
import ImageViewerHost from "./ImageViewerHost.svelte";
import { viewer } from "./viewer.svelte";

// 大きく見る画面を読み込めないとき(デプロイの後に、古い画面が消えたファイルを読もうとした等)。
// 読み込みを失敗させるには、ファイルの初めから置き換える必要があるため、ImageViewerHost のほかのテストと分ける
vi.mock("./ImageViewer.svelte", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

const FAILED = "画像を拡大表示できませんでした。";

it("読み込めなければ、記録して閉じた状態に戻す(次に開くときに読み込み直せるように)", async () => {
  const error = silenceErrors();
  await render(ImageViewerHost);

  viewer.open([{ memoId: "m", id: "a" }], 0);
  await expect.poll(() => viewer.current).toBeNull();
  expect(error).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

it("読み込めなければ、できなかったと、画面と読み上げに伝える(押しても何も起きないように見えないように)", async () => {
  silenceErrors();
  await render(ImageViewerHost);
  await render(Announcer);
  await expectAnnounced(FAILED, async () => viewer.open([{ memoId: "m", id: "a" }], 0));
  const told = page.getByRole("status").filter({ hasText: FAILED });
  expect(isVisuallyHidden(told.element())).toBe(false);
});

it("読み込んでいる間に続けて押しても、できなかったと伝えるのは1度だけ", async () => {
  const error = silenceErrors();
  await render(ImageViewerHost);
  const { container } = await render(Announcer);
  const added: string[] = [];
  const observer = new MutationObserver((changes) => {
    for (const { addedNodes } of changes)
      for (const node of addedNodes) if (node.textContent) added.push(node.textContent);
  });
  observer.observe(container, { childList: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  viewer.open([{ memoId: "m", id: "a" }], 0);
  await tick();
  viewer.open([{ memoId: "m", id: "a" }], 0);
  await expect.poll(() => error.mock.calls.length).toBe(2);
  await tick();
  expect(added).toEqual([FAILED]);
});

it("読み込めなかった後に、もう一度開くと、読み込み直す", async () => {
  const error = silenceErrors();
  await render(ImageViewerHost);
  viewer.open([{ memoId: "m", id: "a" }], 0);
  await expect.poll(() => viewer.current).toBeNull();

  viewer.open([{ memoId: "m", id: "a" }], 0);
  await expect.poll(() => error.mock.calls.length).toBe(2);
});
