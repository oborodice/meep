import { flushSync } from "svelte";
import { expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { markHistory } from "../../../test/history";
import { webp } from "../../../test/images";
import { spinner } from "../../../test/placement";
import { centerOf } from "../../../test/point";
import { focusStandIn } from "../../../test/stand-in";
import ImageViewerHost from "./ImageViewerHost.svelte";
import { LOADING_DELAY_MS } from "./LoadingMark.svelte";
import { viewer } from "./viewer.svelte";

// 大きく見る画面を読み込んでいる間。読み込みを待たせるには、ファイルの初めから置き換える必要があるため、ImageViewerHost のほかのテストと分ける
const held = vi.hoisted(() => Promise.withResolvers<void>());
vi.mock("./ImageViewer.svelte", async (importOriginal) => {
  await held.promise;
  return importOriginal();
});
vi.mock("../load", () => ({ loadImage: vi.fn(async () => webp()) }));

it("初めて開くときの読み込みが長くかかれば、画面の真ん中に待っている印を出し、読み上げにも伝える。読み込めたら、印を消して開く", async () => {
  const history = markHistory();
  onTestFinished(async () => {
    held.resolve();
    viewer.close();
    await history.settled();
  });
  focusStandIn();
  const { container } = await render(ImageViewerHost);
  // 置く所の大きさ・位置に合わせず、画面の真ん中に出るかを見るため、画面とずれた所に置く
  container.style.cssText = "position: relative; width: 200px; height: 100px";
  const region = page.getByRole("status").element();
  useFakeTimeouts();
  viewer.open([{ memoId: "m", id: "a" }], 0);
  flushSync();
  vi.advanceTimersByTime(LOADING_DELAY_MS - 1);
  flushSync();
  expect(spinner(container)).toBeNull();
  vi.advanceTimersByTime(1);
  flushSync();
  const { x, y } = centerOf(spinner(container)!);
  expect(x).toBeCloseTo(window.innerWidth / 2, 0);
  expect(y).toBeCloseTo(window.innerHeight / 2, 0);
  expect(region.textContent.trim()).toBe("画像を読み込んでいます…");

  vi.useRealTimers();
  held.resolve();
  await expect.element(page.getByRole("dialog", { name: "画像の拡大表示" })).toBeVisible();
  expect(spinner(container)).toBeNull();
});
