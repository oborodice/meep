// ブラウザのテストで、指で触る端末(スマホ。`(pointer: coarse)`・`(hover: none)`)にする。テストの終わりに戻す。
// Chromium の操作の窓口(CDP)の、タッチの画面のまね(開発者ツールの端末のまねと同じもの)を使う。
// CSSのメディアの条件(`@media` の `hover` 等)を直接替える `Emulation.setEmulatedMedia` では、`hover` は替わらなかった(2026-12-07に確かめた)
import { onTestFinished, vi } from "vitest";
import { hasFinePointer } from "../lib/focus/pointer";
import { chromium } from "./chromium";
import { spacing } from "./spacing";

export async function emulateTouchScreen(): Promise<void> {
  const session = chromium();
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  onTestFinished(async () => {
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  });
}

// 本物の指の動き(Chromium の操作の窓口のタッチ)で、画面の真ん中から下へ 300px 払う。先に emulateTouchScreen を呼んでおく。
// ブラウザのスクロール等に取られるか(touch-action)まで確かめるため。PointerEvent を送るだけのまねでは、取られない。
// 窓口は画面全体の位置で触れるため、テストの画面が入っている枠の位置を足す
export async function swipeDownByTouch(): Promise<void> {
  const session = chromium();
  const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const x = frame.left + window.innerWidth / 2;
  const y = frame.top + window.innerHeight / 2;
  const touch = (type: string, touchPoints: { x: number; y: number }[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", [{ x, y }]);
  for (let moved = 20; moved <= 300; moved += 20) {
    await touch("touchMove", [{ x, y: y + moved }]);
  }
  await touch("touchEnd", []);
}

// コードから見て、指で触る端末(hasFinePointer が false)にする。テストの終わりに戻す。
// 使うテストのファイルで、pointer.ts を vi.mock(<パス>, { spy: true }) で差し替えておく(ふだんは本物のまま、テストのブラウザは PC)
export function fakeTouchPointer(): void {
  vi.mocked(hasFinePointer).mockReturnValue(false);
  onTestFinished(() => {
    vi.mocked(hasFinePointer).mockReset();
  });
}

// 指で押す所の大きさ(px。app.css の touch)。測るテストが、数を書き写さずに比べるため
export function touchSize(): number {
  return spacing("touch");
}
