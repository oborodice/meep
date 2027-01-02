// ブラウザのテストで、Chromium の操作の窓口(CDP)を使う。変えた表示・押したままのボタンは、テストの終わりに戻す。
// マウスの位置は、どのテストの終わりにも画面の外へ出す(browser-setup.ts)
import { expect, onTestFinished } from "vitest";
import { cdp } from "vitest/browser";
import { inWindow } from "./point";

// 窓口のうち、使う分。窓口の型は @vitest/browser-playwright の型を読み込むと付くが、
// 読み込むと Node.js の型まで src/ に入り、src/ で Node.js を使っても型チェックで止まらなくなるため、ここに書く
type ChromiumSession = {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
};

export function chromium(): ChromiumSession {
  return cdp() as unknown as ChromiumSession;
}

// CSS のメディアの条件(prefers-color-scheme・forced-colors 等)を替える。hover は替わらない(touch.ts)
export async function emulateMedia(features: { name: string; value: string }[]): Promise<void> {
  const session = chromium();
  await session.send("Emulation.setEmulatedMedia", { features });
  onTestFinished(async () => {
    await session.send("Emulation.setEmulatedMedia", { features: [] });
  });
}

export const FAST_ANIMATIONS = 10;
// 動きを止めておくときの速さ。0 に近く、見て分かるほどは進まない。
// 0 にはしない。起動して間もない PC(CI 等)では、速さを戻しても、動きが止まったままになることがあるため。
// Chromium は、速さが 0 の間に画面を描くと、ページの時計を、動きの時刻(速く再生した分だけ、早く進んでいる)まで進める。
// それが PC の起動からの時間より先だと、起動からの時間が追いつくまで、時計も動きも進まない
const HELD_ANIMATIONS = 1e-6;

type AnimationSpeed = 1 | typeof FAST_ANIMATIONS | typeof HELD_ANIMATIONS;

export async function setAnimationSpeed(playbackRate: AnimationSpeed): Promise<void> {
  const session = chromium();
  await session.send("Animation.enable", {});
  await session.send("Animation.setPlaybackRate", { playbackRate });
}

// このテストの間だけ等倍にする。動いている間を見るテスト(速いと、見る前に終わる)と、動きが終わる前に操作するテスト用
export async function normalSpeedAnimations(): Promise<void> {
  await setAnimationSpeed(1);
  onTestFinished(async () => {
    await setAnimationSpeed(FAST_ANIMATIONS);
  });
}

// 動きをほぼ止めておき(動いている途中を、終わる前に確かめる・操作するため)、テストの終わりに戻す
export async function holdAnimations(): Promise<void> {
  await setAnimationSpeed(HELD_ANIMATIONS);
  onTestFinished(async () => {
    await setAnimationSpeed(FAST_ANIMATIONS);
  });
}

// マウスを画面の外(左上の外)へ動かす。マウスの位置はテストが終わっても残り、次のテストで描いた物の上に乗ると、
// マウスを乗せたときの見た目(:hover)が出てしまうため。画面の中のどこに置いても、何かの上に乗りうるため、外に出す
export async function moveMouseAway(): Promise<void> {
  await chromium().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
}

// 要素の左寄りで、マウスの左のボタンを押したままにする(押している間の見た目 :active を確かめるため)。
export async function holdMouseDown(element: Element): Promise<void> {
  const session = chromium();
  const box = element.getBoundingClientRect();
  const at = inWindow({ x: box.left + 10, y: box.top + box.height / 2 });
  const mouse = { button: "left", clickCount: 1, ...at };
  await session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
  onTestFinished(async () => {
    await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
  });
}

// 使い終えたもの(ref の中身)が、メモリに残らないことを確かめる(離れた画面等)。
// 繰り返すのは、一度の片付けで消えるとは限らないため
export async function expectCollected(ref: WeakRef<object>): Promise<void> {
  await expect
    .poll(async () => {
      await chromium().send("HeapProfiler.collectGarbage", {});
      return ref.deref() === undefined;
    })
    .toBe(true);
}
