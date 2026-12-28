import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { nextFrame } from "../../test/frame";
import { quietPeriod } from "../../test/wait";
import { scrollPageTo, spaceAbove } from "../../test/scroll";
import { isBackLayerEntry, openBackLayer } from "./back-layer";
import { keepPlace, placeToRestore, SETTLED_MS, startScreen, type Place } from "./kept-place";
import { markHistory } from "../../test/history";

// どのカードを見ているかを測るのは、使う側(IncrementalList.browser.test.ts)。ここでは、いつ覚え、いつ戻すかを確かめる

const PLACE: Place = { id: "m1", index: 3, top: 20 };
const OTHER: Place = { id: "m2", index: 5, top: 40 };

beforeEach(() => {
  history.replaceState(null, "");
  startScreen();
});

// 見張り始め、始めた時点の分を覚え終えるまで待つ。次に測ると next になる
async function keeping(next: Place) {
  const find = vi.fn(() => PLACE as Place | undefined);
  const stop = keepPlace(find);
  onTestFinished(stop);
  await expect.poll(placeToRestore).toEqual(PLACE);
  find.mockReturnValue(next);
  return { find, stop };
}

const scrolled = () => dispatchEvent(new Event("scroll"));

it("スクロールが止まったら、履歴に覚える", async () => {
  await keeping(OTHER);
  scrolled();
  await expect.poll(placeToRestore).toEqual(OTHER);
});

for (const [when, act] of [
  ["押した", () => dispatchEvent(new PointerEvent("pointerdown"))],
  ["キーを打った", () => dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }))],
  ["画面が裏に回った", () => document.dispatchEvent(new Event("visibilitychange"))],
  ["ページを離れた", () => dispatchEvent(new PageTransitionEvent("pagehide"))],
] as const) {
  it(`止まるのを待つ間に${when}ら、すぐ覚える(その後に移っても残るように)`, async () => {
    await keeping(OTHER);
    scrolled();
    act();
    expect(history.state).toEqual({ place: OTHER });
  });
}

it("スクロールしている間は、測らない", async () => {
  const { find } = await keeping(OTHER);
  find.mockClear();
  const end = performance.now() + SETTLED_MS * 2;
  while (performance.now() < end) {
    scrolled();
    await nextFrame();
  }
  expect(find).not.toHaveBeenCalled();
  await expect.poll(placeToRestore).toEqual(OTHER);
});

it("スクロールしていなければ、押しても測らない", async () => {
  const { find } = await keeping(OTHER);
  find.mockClear();
  dispatchEvent(new PointerEvent("pointerdown"));
  expect(find).not.toHaveBeenCalled();
});

it("キーを押したままの間は、繰り返しのたびに覚えない(Safari が、短い間に何度も書くのを断るため)", async () => {
  await keeping(OTHER);
  scrolled();
  dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", repeat: true }));
  expect(history.state).toEqual({ place: PLACE });
  await expect.poll(placeToRestore).toBeUndefined();
});

it("履歴に置いてあるほかのものは残す", async () => {
  history.replaceState({ other: 1 }, "");
  await keeping(OTHER);
  expect(history.state).toEqual({ other: 1, place: PLACE });
});

it("重ねたものを開いている間も、その印に覚える(開いたまま読み込み直しても、戻せるように)", async () => {
  markHistory();
  await keeping(OTHER);
  const layer = openBackLayer(vi.fn());
  expect(placeToRestore()).toEqual(PLACE);
  scrolled();
  await expect.poll(placeToRestore).toEqual(OTHER);
  expect(isBackLayerEntry()).toBe(true);
  layer.dispose();
  await expect.poll(isBackLayerEntry).toBe(false);
});

it("やめたら、待っていた分も覚えない(移った先の履歴に、前の画面の所を書かないように)", async () => {
  const { stop } = await keeping(OTHER);
  scrolled();
  stop();
  dispatchEvent(new PointerEvent("pointerdown"));
  await new Promise((resolve) => setTimeout(resolve, SETTLED_MS));
  await quietPeriod();
  expect(history.state).toEqual({ place: PLACE });
});

for (const [what, act] of [
  ["キーを打っ", () => userEvent.keyboard("a")],
  ["押し", () => userEvent.click(document.body)],
  ["ホイールで送っ", () => dispatchEvent(new WheelEvent("wheel"))],
] as const) {
  it(`画面を出してから${what}たら、前の所には戻さない。次に画面を移れば、また戻す`, async () => {
    history.replaceState({ place: PLACE }, "");
    expect(placeToRestore()).toEqual(PLACE);
    await act();
    expect(placeToRestore()).toBeUndefined();
    startScreen();
    expect(placeToRestore()).toEqual(PLACE);
  });
}

it("画面を移ると、ページの頭から始める", () => {
  spaceAbove(3);
  scrollPageTo(500);
  startScreen();
  expect(window.scrollY).toBe(0);
});

it("履歴を戻っても、ブラウザは前の位置までスクロールしない(戻す所は、カードで決めるため)", async () => {
  spaceAbove(3);
  const mark = markHistory();
  scrollPageTo(500);
  await nextFrame();
  history.pushState(null, "");
  scrollPageTo(0);
  history.back();
  await mark.settled();
  await quietPeriod();
  expect(window.scrollY).toBe(0);
});
