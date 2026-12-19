// ブラウザのテストで、Chromium の操作の窓口(CDP)を使う。変えた表示・押したままのボタンは、テストの終わりに戻す。
// マウスの位置は、どのテストの終わりにも画面の外へ出す(browser-setup.ts)
import { onTestFinished } from "vitest";
import { cdp } from "vitest/browser";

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

// テストでの動きの再生の速さ(倍)。browser-setup.ts が、どのテストの前にもこの速さにする
export const FAST_ANIMATIONS = 10;

// 動き(CSS の animation・transition)を再生する速さを変える(1で等倍)
export async function setAnimationSpeed(playbackRate: number): Promise<void> {
  const session = chromium();
  await session.send("Animation.enable", {});
  await session.send("Animation.setPlaybackRate", { playbackRate });
}

// このテストの間だけ、動きを等倍で再生する(動きが終わる前に操作する場面を作るテスト用)。終わったら速くし直す
export async function normalSpeedAnimations(): Promise<void> {
  await setAnimationSpeed(1);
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
// 窓口は画面全体の位置で押すため、テストの画面が入っている枠の位置を足す
export async function holdMouseDown(element: Element): Promise<void> {
  const session = chromium();
  const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const box = element.getBoundingClientRect();
  const at = { x: frame.left + box.left + 10, y: frame.top + box.top + box.height / 2 };
  const mouse = { button: "left", clickCount: 1, ...at };
  await session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
  onTestFinished(async () => {
    await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
  });
}
