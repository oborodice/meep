import { expect, it, onTestFinished, vi } from "vitest";
import { observeNear } from "./near";
import { nextFrame } from "../test/frame";
import { scrollPageTo, spaceAbove } from "../test/scroll";

// 画面から screens 画面分下に、見張る要素を置く
function placeBelow(screens: number): HTMLElement {
  spaceAbove(screens);
  const element = document.body.appendChild(document.createElement("div"));
  element.style.height = "10px";
  onTestFinished(() => element.remove());
  return element;
}

// 見張り始め、テストの終わりに止める
function watch(element: Element, margin: string) {
  const callback = vi.fn();
  const stop = observeNear(element, margin, callback);
  onTestFinished(stop);
  return { callback, stop };
}

it("始めた時点で近ければ、すぐ呼ぶ", async () => {
  const { callback } = watch(placeBelow(0), "0px");
  await expect.poll(() => callback).toHaveBeenCalledOnce();
});

it("遠ければ呼ばず、近づいたら呼ぶ", async () => {
  const { callback } = watch(placeBelow(3), "0px");
  await nextFrame();
  expect(callback).not.toHaveBeenCalled();
  scrollPageTo(window.innerHeight * 3);
  await expect.poll(() => callback).toHaveBeenCalledOnce();
});

it("範囲を広げた分だけ、画面に入る前に呼ぶ(iframe の中でも。見る範囲がこのページの画面のため)", async () => {
  // 画面の下の端から半画面分下に置き、広げない見張りと、下へ1画面分広げた見張りを付ける
  const element = placeBelow(1.5);
  const narrow = watch(element, "0px");
  const wide = watch(element, "0px 0px 100% 0px");
  await expect.poll(() => wide.callback).toHaveBeenCalledOnce();
  await nextFrame();
  expect(narrow.callback).not.toHaveBeenCalled();
});

it("離れてまた近づいたら、もう一度呼ぶ", async () => {
  const { callback } = watch(placeBelow(3), "0px");
  scrollPageTo(window.innerHeight * 3);
  await expect.poll(() => callback).toHaveBeenCalledOnce();
  scrollPageTo(0);
  await nextFrame();
  scrollPageTo(window.innerHeight * 3);
  await expect.poll(() => callback).toHaveBeenCalledTimes(2);
});

it("返した関数で止めたら、近づいても呼ばない", async () => {
  const { callback, stop } = watch(placeBelow(3), "0px");
  await nextFrame();
  stop();
  scrollPageTo(window.innerHeight * 3);
  await nextFrame();
  await nextFrame();
  expect(callback).not.toHaveBeenCalled();
});
