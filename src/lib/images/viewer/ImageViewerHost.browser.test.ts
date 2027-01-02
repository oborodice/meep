import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { loadImage } from "../load";
import ImageViewerHost from "./ImageViewerHost.svelte";
import { viewer } from "./viewer.svelte";
import { markHistory } from "../../../test/history";
import { allowFocusLoss } from "../../../test/focus-guard";
import { focusStandIn } from "../../../test/stand-in";
import { webp } from "../../../test/images";

// 大きく見る画面そのものは、ImageViewer のテストで確かめる。ここでは、開いた・閉じたとのつなぎだけ
vi.mock("../load", () => ({ loadImage: vi.fn(async () => webp()) }));

const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });

let mark: ReturnType<typeof markHistory>;

beforeEach(() => {
  mark = markHistory();
});

// 開いたボタンの代わり。閉じたら、ブラウザがここへ選択を戻す(アプリでは、押したサムネイル)
beforeEach(() => {
  focusStandIn();
});

afterEach(async () => {
  viewer.close();
  await mark.settled();
});

it("開くまでは出さない", async () => {
  await render(ImageViewerHost);
  await expect.element(dialog).not.toBeInTheDocument();
});

it("開いていない間は、画面の真ん中を押しても、後ろのページが受ける(待っている印の置き場所が、画面いっぱいにあるため)", async () => {
  const { container } = await render(ImageViewerHost);
  const hit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  expect(hit).not.toBeNull();
  expect(container.contains(hit) && hit !== container).toBe(false);
});

it("開くと、渡した並びの始めの画像から出す", async () => {
  await render(ImageViewerHost);
  viewer.open(
    [
      { memoId: "m", id: "a" },
      { memoId: "m", id: "b" },
    ],
    1,
  );
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  expect(loadImage).toHaveBeenCalledWith("m", "b", expect.anything());
});

it("画面で閉じると、何も出していない状態に戻す", async () => {
  await render(ImageViewerHost);
  viewer.open([{ memoId: "m", id: "a" }], 0);
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(viewer.current).toBeNull();
});

it("閉じた後に、もう一度開くと、また出す(2回目は、初めに読み込んだ画面を使う)", async () => {
  await render(ImageViewerHost);
  viewer.open([{ memoId: "m", id: "a" }], 0);
  await dialog.getByRole("button", { name: "閉じる" }).click();
  // 閉じたときに戻した履歴が戻り終えるまで待つ(押し直す間に戻り終える、使うときと同じにする)
  await mark.settled();
  viewer.open(
    [
      { memoId: "m", id: "a" },
      { memoId: "m", id: "b" },
    ],
    1,
  );
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
});

it("消えたら(サインイン画面に切り替わった等)、閉じた状態にする(戻ったときに開き直さない)", async () => {
  // 選んでいる閉じるボタンごと消すため
  allowFocusLoss();
  const { unmount } = await render(ImageViewerHost);
  viewer.open([{ memoId: "m", id: "a" }], 0);
  await expect.element(dialog).toBeInTheDocument();
  unmount();
  expect(viewer.current).toBeNull();
  await render(ImageViewerHost);
  await expect.element(dialog).not.toBeInTheDocument();
});
